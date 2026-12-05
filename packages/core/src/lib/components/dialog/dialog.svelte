<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { BaseProps } from '../../base-props.js';
	import type { SpacingStep } from '../../internal/types.js';
	import type { DialogPosition } from './dialog.stylex.js';

	/**
	 * Extensible variant map for Dialog. Theme packages add custom variants via
	 * TypeScript module augmentation.
	 */
	export interface DialogVariantMap {
		standard: true;
		fullscreen: true;
	}

	export type DialogVariant = keyof DialogVariantMap;

	/**
	 * Dialog purpose — controls dismissal behavior.
	 * - `required`: mandatory flows — disables all exit methods
	 * - `form`: user forms — prevents backdrop click, allows Escape
	 * - `info`: informational — allows all exit methods
	 */
	export type DialogPurpose = 'required' | 'form' | 'info';

	export interface DialogProps extends BaseProps<HTMLDialogElement> {
		/** Whether the dialog is open. */
		isOpen: boolean;
		/**
		 * Renders dialog content inline without the `<dialog>` element, backdrop,
		 * modal behavior, or dialog-managed autofocus. For documentation previews
		 * and showcases only — not for production UIs.
		 * @default false
		 */
		isInline?: boolean;
		/**
		 * Fired when the dialog visibility changes. Called with `false` when the
		 * dialog requests to be hidden; when that fires depends on `purpose`.
		 */
		onOpenChange: (isOpen: boolean) => unknown;
		/**
		 * Width of the dialog. Numbers are pixels, strings pass through. Ignored
		 * when `variant` is `fullscreen`.
		 * @default 400
		 */
		width?: number | string;
		/**
		 * Maximum height; the actual height fits the content. Numbers are pixels,
		 * strings pass through. Ignored when `variant` is `fullscreen`.
		 * @default '75dvh'
		 */
		maxHeight?: number | string;
		/**
		 * Static position. By default the dialog is centered. Ignored when
		 * `variant` is `fullscreen`.
		 */
		position?: Readonly<DialogPosition>;
		/**
		 * - `standard`: normal dialog with configurable dimensions
		 * - `fullscreen`: takes up the entire viewport
		 * @default 'standard'
		 */
		variant?: DialogVariant;
		/**
		 * Configures dismissals — see `DialogPurpose`.
		 * @default 'info'
		 */
		purpose?: DialogPurpose;
		/**
		 * Internal padding on the spacing scale. When omitted, uses the dialog
		 * theme default.
		 */
		padding?: SpacingStep;
		/** Optional attachment on the `<dialog>` element (internal, e.g. AlertDialog motion). */
		attachDialog?: Attachment<HTMLDialogElement>;
		/** The content, typically a `Layout` with header/content/footer slots. */
		children: Snippet;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { cx, mergeStyle } from '../../internal/sx.js';
	import { themeProps } from '../../internal/theme-props.js';
	import { devWarn } from '../../utils/dev-warning.js';
	import {
		cancelLayerFocus,
		focusForLastInputTemporarily,
		isLayerFocusStranded,
		prepareFocusRepairOnRemoval,
		restoreLayerFocus,
		trackLayerFocus,
		type LayerFocusRecord
	} from '../../utils/focus-return.js';
	import { isHTMLElement } from '../../utils/node-type.js';
	import { useScrollLock } from '../../hooks/use-scroll-lock.svelte.js';
	import { holdEntranceInput } from '../layer/hold-entrance-input.js';
	import LayerDepthProvider from '../layer/layer-depth-provider.svelte';
	import LayoutContainerScope from '../layout/layout-container-scope.svelte';
	import ModalAnnounceProvider from '../../hooks/modal-announce-provider.svelte';
	import { useLayerDismissal } from '../layer/use-layer-dismissal.svelte.js';
	import { spacingStepToToken } from '../../internal/padding.stylex.js';
	import type { SpacingToken } from '../../internal/container.stylex.js';
	import { setDialogContext } from './dialog-context.svelte.js';
	import {
		dialogAttrs,
		dialogInlineAttrs,
		dialogInnerAttrs,
		resolveDialogSizing
	} from './dialog.stylex.js';

	/**
	 * A dialog on the native `<dialog>` element, driven imperatively through
	 * `showModal()`/`close()`. Designed to wrap a `Layout` for structured content;
	 * the browser's built-in modal behavior (top layer, backdrop, focus scoping)
	 * is what upstream relies on, so there is no `<Layer>` portal here.
	 *
	 * @example
	 * ```svelte
	 * <Dialog {isOpen} onOpenChange={(open) => (isOpen = open)}>
	 *   <Layout>
	 *     {#snippet header()}
	 *       <DialogHeader title="Title" onOpenChange={(open) => (isOpen = open)} />
	 *     {/snippet}
	 *     {#snippet content()}<LayoutContent>Content</LayoutContent>{/snippet}
	 *     {#snippet footer()}<LayoutFooter hasDivider>Actions</LayoutFooter>{/snippet}
	 *   </Layout>
	 * </Dialog>
	 * ```
	 */
	const {
		isOpen,
		isInline = false,
		onOpenChange,
		width = 400,
		maxHeight = '75dvh',
		position,
		variant = 'standard',
		purpose = 'info',
		padding,
		attachDialog,
		children,
		xstyle,
		class: className,
		style: styleProp,
		...rest
	}: DialogProps = $props();

	// When no explicit padding, cascade from the dialog theme default.
	const useThemeDefault = $derived(padding == null);
	const effectivePadding = $derived<SpacingStep>(padding ?? 4);
	const paddingToken = $derived<SpacingToken>(spacingStepToToken[effectivePadding]);
	const isFullscreen = $derived(variant === 'fullscreen');

	// A dialog open on the server was present on page load, so it opens settled,
	// with no entry motion; its later opens animate as usual (spec:AST-013 FR13).
	// Upstream's `useSettledOpen`; the latch ends on the first close.
	// svelte-ignore state_referenced_locally
	let opensSettled = $state(isOpen && !isInline);

	$effect(() => {
		if (!isOpen) {
			opensSettled = false;
		}
	});

	// Derive dismissal behavior from purpose.
	const allowEscape = $derived(purpose !== 'required');
	const allowBackdropClick = $derived(purpose === 'info');

	// A standard dialog's resolved surface dimensions: `width` is the *preferred*
	// width, clamped to the dynamic viewport with a gutter each side. `null` when
	// fullscreen — that variant sizes itself and ignores both props.
	const standardSizing = $derived(isFullscreen ? null : resolveDialogSizing(width, maxHeight));

	// Default accessible name: publish a title id through the dialog context so a
	// `DialogHeader` applies it to its heading (mirroring `AlertDialog`'s explicit
	// id wiring). Whether to *emit* the default `aria-labelledby` is decided
	// imperatively in the attachment below, by checking whether the title element
	// actually rendered — so a dialog with no header never points at a missing id.
	const titleId = $props.id();

	// Consumer-provided labels always win over the DialogHeader default.
	const hasConsumerName = $derived(rest['aria-label'] != null || rest['aria-labelledby'] != null);

	function syncDefaultLabelOnNode(node: HTMLDialogElement): void {
		if (hasConsumerName) {
			return;
		}
		const hasTitle = node.querySelector(`#${CSS.escape(titleId)}`) != null;
		if (hasTitle) {
			node.setAttribute('aria-labelledby', titleId);
		} else {
			node.removeAttribute('aria-labelledby');
		}
	}

	function syncDefaultName(isTitleMounted?: boolean): void {
		const node = dialogEl;
		if (node == null || hasConsumerName) {
			return;
		}
		if (isTitleMounted === undefined) {
			syncDefaultLabelOnNode(node);
		} else if (isTitleMounted) {
			node.setAttribute('aria-labelledby', titleId);
		} else if (node.getAttribute('aria-labelledby') === titleId) {
			node.removeAttribute('aria-labelledby');
		}
	}

	// Read by `DialogHeader` to suppress autofocus in inline previews, and for the
	// id it puts on its heading.
	setDialogContext(() => ({ isInline, titleId, syncDefaultName }));

	const syncDefaultLabel: Attachment<HTMLDialogElement> = (node) => {
		const skip = hasConsumerName;
		untrack(() => {
			if (!skip) {
				syncDefaultLabelOnNode(node);
			}
		});
	};

	// Dev-time guardrail: an open modal should always have an accessible name. The
	// header-title check reads the DOM, so this stays in an effect; the flag keeps
	// it to one warning per component instance.
	let warnedUnnamedDialog = false;
	$effect(() => {
		const open = isOpen;
		const inline = isInline;
		const named = hasConsumerName;
		untrack(() => {
			const hasHeaderTitle = dialogEl?.querySelector(`#${CSS.escape(titleId)}`) != null;
			if (open && !inline && !named && !hasHeaderTitle && !warnedUnnamedDialog) {
				warnedUnnamedDialog = true;
				devWarn(
					'Dialog',
					'open dialog has no accessible name. Add a DialogHeader ' +
						'with a `title`, or pass `aria-label`/`aria-labelledby`.'
				);
			}
		});
	});

	let dialogEl = $state<HTMLDialogElement>();
	// The element focused when the dialog opened — for the directional animation
	// origin and for focus restoration on close. Not reactive, mirroring upstream's ref.
	let triggerEl: HTMLElement | null = null;
	let focusRecord: LayerFocusRecord | null = null;

	/**
	 * A normalized vector from the trigger toward the viewport center, scaled to
	 * `distance` — the origin of the entry animation.
	 */
	function getDialogDirection(
		triggerElement: HTMLElement,
		distance = 16
	): { x: number; y: number } {
		const r = triggerElement.getBoundingClientRect();
		const dx = r.left + r.width / 2 - window.innerWidth / 2;
		const dy = r.top + r.height / 2 - window.innerHeight / 2;
		const dist = Math.sqrt(dx * dx + dy * dy) || 1;
		return {
			x: Math.round((dx / dist) * distance),
			y: Math.round((dy / dist) * distance)
		};
	}

	// Open/close lifecycle — skipped inline. Effects never run on the server, so
	// upstream's `useIsomorphicLayoutEffect`/SSR guards are not needed.
	$effect(() => {
		if (isInline) return;
		const dialog = dialogEl;
		if (!dialog) return;

		if (isOpen) {
			const dialogDocument = dialog.ownerDocument ?? document;
			const doc = dialogDocument.hasFocus() ? dialogDocument : document;
			const opener = doc.activeElement as HTMLElement | null;
			triggerEl = opener;
			if (focusRecord != null) {
				cancelLayerFocus(focusRecord);
			}
			focusRecord = trackLayerFocus({
				getLayer: () => dialogEl ?? null,
				opener: isHTMLElement(opener) ? opener : null,
				doc,
				isFocusMovedInOnOpen: true,
				focus: (element) => focusForLastInputTemporarily(element, { preventScroll: true })
			});
			if (opener && opener !== document.body) {
				const dir = getDialogDirection(opener);
				dialog.style.setProperty('--dialog-dir-x', `${dir.x}px`);
				dialog.style.setProperty('--dialog-dir-y', `${dir.y}px`);
			} else {
				dialog.style.setProperty('--dialog-dir-x', '0px');
				dialog.style.setProperty('--dialog-dir-y', '16px');
			}

			if (!dialog.open) {
				dialog.showModal();
				// React's autoFocus fires before showModal makes the dialog visible,
				// so upstream focuses the first [data-autofocus] itself. Same here.
				const autofocusTargets = dialog.querySelectorAll<HTMLElement>('[data-autofocus]');
				for (const target of autofocusTargets) {
					// A request belongs to its nearest dialog. One inside a nested
					// dialog is that dialog's, open or closed.
					if (target.closest('dialog') !== dialog) {
						continue;
					}
					const hiddenAncestor = target.closest('[hidden], [inert], [aria-hidden="true"]');
					if (hiddenAncestor == null || !dialog.contains(hiddenAncestor)) {
						target.focus();
						break;
					}
				}
			}
			// Under a coarse primary pointer, nothing takes a tap during the
			// entrance; keys and assistive technology stay live. The effect cleanup
			// releases the hold on close or unmount.
			return holdEntranceInput(dialog) ?? undefined;
		} else {
			const record = focusRecord;
			focusRecord = null;
			const wasStranded = record != null && isLayerFocusStranded(record);
			if (dialog.open) dialog.close();
			if (record != null) {
				restoreLayerFocus(record, { wasStranded });
				cancelLayerFocus(record);
			}
			triggerEl = null;
		}
	});

	// Repair focus if an open modal dialog is removed directly from the DOM.
	$effect(() => {
		if (isInline || dialogEl == null) {
			return;
		}
		const dialog = dialogEl;
		const repairOnRemoval = prepareFocusRepairOnRemoval(dialog);
		return () => {
			const record = focusRecord;
			if (record == null) {
				return;
			}
			repairOnRemoval(() => {
				restoreLayerFocus(record, { warnsWhenNothingQualifies: false });
			});
			queueMicrotask(() => {
				if (!dialog.isConnected) {
					cancelLayerFocus(record);
				}
			});
		};
	});

	// Lock body scroll while open (iOS Safari workaround); skipped inline.
	useScrollLock(() => isOpen && !isInline);

	/**
	 * Join the shared layer dismissal stack. The stack owns the Escape listener
	 * and routes each press to the top-most layer, so this dialog does not listen
	 * itself — that is what stops a modal opened from inside another modal (or a
	 * popover opened inside this one) from closing two layers on one press.
	 *
	 * A `required` dialog registers as `block`: it must not be dismissed, and the
	 * press must not fall through and dismiss a layer behind it either.
	 *
	 * Inline mode opts out — it renders dialog content in normal flow, with
	 * nothing layered over anything.
	 *
	 * Neither `getContainer` nor `isPresent` is passed, as upstream passes
	 * neither: the dialog wraps its own content in `LayerDepthProvider`, so
	 * anything opened from inside it is already deeper than it in the tree, and
	 * `isOpen` is the same prop the `<dialog>` is driven from, so registration
	 * cannot lag the DOM.
	 */
	const { shouldDismissOnCloseRequest } = useLayerDismissal(() => ({
		isActive: isOpen,
		isEnabled: !isInline,
		escapeBehavior: allowEscape ? 'close' : 'block',
		onDismiss: () => {
			onOpenChange(false);
		}
	}));

	/**
	 * The native `cancel` event is the browser's own close-watcher firing: an
	 * Android back gesture, or a close request the stack never saw a press for.
	 * Escape presses the stack owns never arrive here — it `preventDefault()`s
	 * those, which suppresses the close watcher.
	 *
	 * Always `preventDefault` so the browser cannot close a controlled `<dialog>`
	 * behind our back, then answer the request with the stack's own rules: only
	 * the top-most layer dismisses, a `required` dialog swallows it, and nothing
	 * dismisses while an IME composition is in progress.
	 *
	 * There is no keydown handler beside it any more. The dialog used to listen
	 * for Escape itself, guarding on `isImeKeyEvent` and deferring to
	 * `hasActiveFocusTrapEscape()`; upstream 0.5.0 deleted that whole effect when
	 * the shared stack landed, and both guards now live in the stack — the IME
	 * one for every layer at once, the ordering one as depth rather than as a
	 * question about focus traps specifically. A consumer's own `onkeydown`
	 * therefore reaches the element through `{...safeRest}` with nothing to
	 * compose it with.
	 */
	function handleCancel(event: Event): void {
		event.preventDefault();
		if (!shouldDismissOnCloseRequest()) return;
		if (allowEscape) onOpenChange(false);
	}

	function handleClick(event: MouseEvent): void {
		// A ::backdrop click targets the <dialog> itself; child clicks target the
		// child. The equality guard also avoids false positives from native popups.
		if (event.target === event.currentTarget && allowBackdropClick) {
			onOpenChange(false);
		}
	}

	const theme = $derived(themeProps('dialog', { variant }));
	const root = $derived(
		dialogAttrs({ isOpen, isFullscreen, standardSizing, position, opensSettled, xstyle })
	);
	const inlineRoot = $derived(dialogInlineAttrs({ isFullscreen, standardSizing, xstyle }));
	const inner = $derived(
		dialogInnerAttrs({
			useThemeDefault,
			paddingToken,
			effectivePadding,
			maxHeight: standardSizing?.maxHeight,
			isFullscreen
		})
	);

	// Strip the native `open` attribute from rest props — passing it to a modal
	// <dialog> throws InvalidStateError; open state is driven imperatively.
	const safeRest = $derived.by(() => {
		const r = { ...rest } as Record<string, unknown>;
		delete r.open;
		return r;
	});
</script>

{#snippet innerContent()}
	<div class={inner.class} style={inner.style}>
		<LayoutContainerScope container="dialog">
			{@render children()}
		</LayoutContainerScope>
	</div>
{/snippet}

{#if isInline}
	{#if isOpen}
		<div
			{...safeRest}
			{...theme}
			class={cx(theme.class, inlineRoot.class, className)}
			style={mergeStyle(inlineRoot.style, styleProp as string | undefined)}
		>
			<LayerDepthProvider>{@render innerContent()}</LayerDepthProvider>
		</div>
	{/if}
{:else}
	<dialog
		bind:this={dialogEl}
		{...safeRest}
		{...theme}
		class={cx(theme.class, root.class, className)}
		style={mergeStyle(root.style, styleProp as string | undefined)}
		onclick={handleClick}
		oncancel={handleCancel}
		aria-modal="true"
		{...purpose === 'required' ? { role: 'alertdialog' } : {}}
		{@attach syncDefaultLabel}
		{@attach attachDialog}
	>
		<ModalAnnounceProvider dialogRef={() => dialogEl ?? null} {isOpen}>
			<LayerDepthProvider>{@render innerContent()}</LayerDepthProvider>
		</ModalAnnounceProvider>
	</dialog>
{/if}
