<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { BaseProps } from '../../base-props.js';

	export interface MobileNavProps extends BaseProps<HTMLElement> {
		/**
		 * Whether the drawer is open.
		 * Inside AppShell, this is managed automatically via context.
		 * Outside AppShell, provide this prop to control the drawer yourself.
		 */
		isOpen?: boolean;

		/**
		 * Callback fired when the drawer visibility changes.
		 * Called with `false` when the drawer should close
		 * (backdrop click, escape, close button).
		 * Inside AppShell, this is managed automatically via context.
		 * Outside AppShell, provide this prop to control the drawer yourself.
		 */
		onOpenChange?: (isOpen: boolean) => void;

		/** Drawer content — typically `SideNavSection`/`SideNavItem`, or anything. */
		children: Snippet;

		/**
		 * Header content for the drawer, rendered next to the close button.
		 * A string gets a `<Heading level={2}>`; a snippet is rendered as-is
		 * (a logo, a `SideNavHeading`, a search box).
		 */
		header?: string | Snippet;

		/**
		 * Width of the drawer in pixels.
		 * @default 320
		 */
		width?: number;

		/**
		 * Which side the drawer slides from.
		 * - `'start'` — slides from the inline-start edge (left in LTR)
		 * - `'end'` — slides from the inline-end edge (right in LTR)
		 * - `'auto'` — determined by the trigger element's position: if the
		 *   toggle is in the start half of the viewport the drawer opens from
		 *   start, otherwise from end.
		 * @default 'auto'
		 */
		side?: 'start' | 'end' | 'auto';

		/** Accessible label. Falls back to a string `header`, then 'Navigation'. */
		label?: string;
	}
</script>

<script lang="ts">
	import { useTranslator } from '../../i18n/index.js';
	import { cx, mergeStyle } from '../../internal/sx.js';
	import { themeProps } from '../../internal/theme-props.js';
	import { useAppShellMobile } from '../app-shell/app-shell-mobile-context.svelte.js';
	import Button from '../button/button.svelte';
	import Heading from '../heading/heading.svelte';
	import Icon from '../icon/icon.svelte';
	import { holdScrollbarGutter, type ScrollbarGutterHold } from '../../hooks/scrollbar-gutter.js';
	import { isRtlElement } from '../../hooks/is-rtl-element.js';
	import { useIsHydrating } from '../../hooks/use-is-hydrating.svelte.js';
	import LayerDepthProvider from '../layer/layer-depth-provider.svelte';
	import { useLayerDismissal } from '../layer/use-layer-dismissal.svelte.js';
	import ModalAnnounceProvider from '../../hooks/modal-announce-provider.svelte';
	import { resolveCloseDelay } from './close-timing.js';
	import {
		mobileNavContentAttrs,
		mobileNavDialogAttrs,
		mobileNavDrawerAttrs,
		mobileNavHeaderAttrs,
		mobileNavHeaderTextStyle
	} from './mobile-nav.stylex.js';

	/**
	 * A full-height slide-out drawer for mobile navigation — the mobile
	 * counterpart to `SideNav`, taking the same children.
	 *
	 * Like `Dialog` and `Lightbox`, and unlike every popover in this library, it
	 * is a **native `<dialog>` opened with `showModal()`**: the browser gives it
	 * the top layer (so no `z-index` is needed anywhere), `::backdrop`, body
	 * scroll lock and focus containment.
	 *
	 * Escape is owned by the shared dismissal stack (`useLayerDismissal`), so a
	 * drawer opened over another layer takes the press and nothing behind it
	 * closes. The native `cancel` event still handles the dismissals the browser
	 * starts itself, such as the Android back gesture.
	 *
	 * Inside an `AppShell`, `isOpen`/`onOpenChange` come from context. Standalone,
	 * pass them yourself.
	 *
	 * @example
	 * ```svelte
	 * <MobileNav bind:isOpen header="Navigation">
	 *   <SideNavItem label="Home" href="/" />
	 * </MobileNav>
	 * ```
	 */
	let {
		isOpen: isOpenProp,
		onOpenChange: onOpenChangeProp,
		children,
		header,
		width = 320,
		side = 'auto',
		label,
		xstyle,
		class: className,
		style: styleProp,
		onclick: onclickProp,
		id: idProp,
		...rest
	}: MobileNavProps = $props();

	const t = useTranslator();
	// Read from AppShell context as fallback.
	const appShellMobile = useAppShellMobile();

	const isOpen = $derived(isOpenProp ?? appShellMobile().isMobileNavOpen);

	// Share the id from the AppShell context so the toggle's `aria-controls`
	// resolves to this drawer; fall back to a locally generated id when used
	// standalone.
	const fallbackId = $props.id();
	const dialogId = $derived(appShellMobile().mobileNavId || fallbackId);

	function onOpenChange(open: boolean): void {
		if (onOpenChangeProp) {
			onOpenChangeProp(open);
			return;
		}
		if (open) {
			appShellMobile().openMobileNav();
		} else {
			appShellMobile().closeMobileNav();
		}
	}

	// `$state` rather than a plain `let` so the open/close effect re-runs once
	// `bind:this` lands — the ordering-proof shape `Lightbox` settled on.
	let dialogEl = $state<HTMLDialogElement>();
	// Plain `let`s: values that must survive without causing a re-run.
	let closeTimeout: ReturnType<typeof setTimeout> | null = null;
	// The gutter held open in place of the scrollbar `overflow: clip` hides.
	// Upstream keeps it in a `useRef` for the same reason it is a plain `let`
	// here: it is written from inside the effect that reads it, and a `$state`
	// would make that write re-run the effect.
	let gutter: ScrollbarGutterHold | null = null;

	/** Gives back the gutter held open in place of the hidden scrollbar. */
	function releaseGutter(): void {
		if (gutter) {
			gutter.release();
			gutter = null;
		}
	}

	// For side='auto', the edge is resolved on the transition to open (or to
	// `auto` while open) before the DOM is committed, so the drawer never
	// slides in from the wrong edge on the first frame.
	let autoSide = $state<'start' | 'end'>('end');
	let wasAutoOpen = false;
	const isAutoOpen = $derived(isOpen && side === 'auto');
	const isHydrating = useIsHydrating();
	const resolvedSide = $derived(side === 'auto' ? autoSide : side);

	$effect.pre(() => {
		if (isHydrating()) {
			return;
		}
		if (isAutoOpen === wasAutoOpen) {
			return;
		}
		wasAutoOpen = isAutoOpen;
		if (!isAutoOpen) {
			return;
		}
		// The opener is the focused element. If a tap left no focus, or focus is
		// already inside this dialog (a server-open drawer, where showModal()
		// ran before this), fall back to the element whose `aria-controls` names
		// this dialog.
		const active = document.activeElement as HTMLElement | null;
		const hasOpenerFocus =
			active !== null && active !== document.body && !dialogEl?.contains(active);
		const dialogIds = [dialogId, dialogEl?.id, idProp].filter((v): v is string => Boolean(v));
		const trigger =
			hasOpenerFocus && active
				? active
				: Array.from(document.querySelectorAll<HTMLElement>('[aria-controls]')).find((el) =>
						(el.getAttribute('aria-controls') ?? '')
							.split(/\s+/)
							.some((token) => token !== '' && dialogIds.includes(token))
					);
		if (trigger) {
			const rect = trigger.getBoundingClientRect();
			const triggerCenter = rect.left + rect.width / 2;
			const half = window.innerWidth / 2;
			// An opener in the inline-start half opens the drawer at the start. A
			// centred opener opens it at the end in both directions.
			const isInStartHalf = isRtlElement(trigger) ? triggerCenter > half : triggerCenter < half;
			autoSide = isInStartHalf ? 'start' : 'end';
		}
	});

	/**
	 * Open/close the dialog via `showModal()`/`close()`. `close()` is delayed so
	 * the slide-out transition can play.
	 *
	 * **The delayed close stopped being dead code at upstream 0.4.5**, and this
	 * port's matching debt retires with it. It used to be unreachable on both
	 * sides: the teardown closed the dialog before the delay could fire, because
	 * the unmount close lived in this same effect. Upstream split it into the
	 * unmount-only effect below precisely so an `isOpen` flip no longer cuts the
	 * slide-out off.
	 */
	$effect(() => {
		const dialog = dialogEl;
		if (!dialog) {
			return;
		}

		if (isOpen) {
			// Taken first: every mutation below is one that can hide the scrollbar,
			// and the gutter has to be measured while it is still there.
			gutter ??= holdScrollbarGutter(document.documentElement);

			if (!dialog.open) {
				dialog.showModal();
			}
			// Prevent background scrolling and iOS pull-to-refresh.
			// overflow: clip avoids creating a scroll container (unlike hidden),
			// so there's no scroll bounce and no need to save/restore scroll position.
			document.documentElement.style.overflow = 'clip';
			gutter.settle();
		} else if (dialog.open) {
			document.documentElement.style.overflow = '';
			releaseGutter();

			closeTimeout = setTimeout(() => {
				dialog.close();
			}, resolveCloseDelay(dialog));
		}

		return () => {
			if (closeTimeout) {
				clearTimeout(closeTimeout);
				closeTimeout = null;
			}
			document.documentElement.style.overflow = '';
			releaseGutter();
		};
	});

	/**
	 * Close the native dialog on unmount if it is still open, so the next open
	 * cleanly calls `showModal()` again — leaving it `open` makes `showModal()` a
	 * no-op forever after, which is the regression upstream's
	 * `MobileNavReopen.test.tsx` exists to pin. It is also what stops a drawer
	 * unmounted mid-open from leaving the browser's top layer occupied.
	 *
	 * **A separate unmount-only effect, not part of the open/close effect above**:
	 * folded in there it would close the dialog on every `isOpen` flip and cut off
	 * the delayed slide-out close. Reading `dialogEl` tracks it, so this re-runs
	 * once when `bind:this` lands — the teardown it replaces captured `undefined`
	 * and does nothing, which is the intended no-op.
	 */
	$effect(() => {
		const dialog = dialogEl;
		return () => {
			if (dialog?.open) {
				dialog.close();
			}
		};
	});

	/**
	 * Join the shared dismissal stack for as long as the drawer is open. No
	 * `escapeBehavior` (it closes, which is the default), no `getContainer` (the
	 * `LayerDepthProvider` below is what tells the stack about nesting) and no
	 * `isPresent` — `isOpen` is the prop that drives `showModal()` in the same
	 * flush, so registration and the DOM cannot disagree.
	 */
	const { shouldDismissOnCloseRequest } = useLayerDismissal(() => ({
		isActive: isOpen,
		onDismiss: () => onOpenChange(false)
	}));

	/**
	 * The native `cancel` event is the browser's own close-watcher firing: an
	 * Android back gesture, or a close request the stack never saw a press for.
	 * Escape presses the stack owns never arrive here — it `preventDefault()`s
	 * those, which suppresses the close watcher.
	 *
	 * Always `preventDefault` so the browser cannot close a controlled `<dialog>`
	 * behind the component's back, then answer with the stack's own rules:
	 * top-most only, and never while an IME composition is in progress.
	 */
	function handleCancel(event: Event): void {
		event.preventDefault();
		if (!shouldDismissOnCloseRequest()) {
			return;
		}
		onOpenChange(false);
	}

	// Upstream's `composeEventHandlers(onClickProp, handleDialogClick)`: the
	// consumer's handler runs first and can opt out of the built-in dismissal with
	// `event.preventDefault()`. The early return *is* that opt-out — without it a
	// caller pinning the drawer open would be ignored.
	function handleDialogClick(event: MouseEvent): void {
		onclickProp?.(event as MouseEvent & { currentTarget: EventTarget & HTMLElement });
		if (event.defaultPrevented) {
			return;
		}
		// Only close when the click landed directly on the dialog element (the
		// transparent overlay), not on the drawer or its children.
		if (event.target === event.currentTarget) {
			onOpenChange(false);
		}
	}

	const isStart = $derived(resolvedSide === 'start');
	const hasStringHeader = $derived(typeof header === 'string');

	const theme = $derived(themeProps('mobile-nav', { side: resolvedSide }));
	const drawerTheme = $derived(themeProps('mobile-nav-drawer', { side: resolvedSide }));
	const dialogAttrs = $derived(mobileNavDialogAttrs(isOpen, xstyle));
	const drawerAttrs = $derived(mobileNavDrawerAttrs(width, isStart, isOpen));
	// `!!header`, not `header != null` — upstream's condition is `!header &&
	// styles.headerNoTitle`, so an empty-string header right-aligns the close
	// button. (It still renders the empty `<Heading>`, which is upstream being
	// internally inconsistent for that input; the class is the part we can match.)
	const headerAttrs = $derived(mobileNavHeaderAttrs(!!header));
	const contentAttrs = mobileNavContentAttrs();
</script>

{#snippet closeIcon()}
	<Icon icon="close" color="inherit" />
{/snippet}

<!--
	`{...rest}` sits after the theme/class/style block and before the explicit
	attributes, which is upstream's position exactly: a consumer's `data-*` beats
	the theme reflection, while `aria-label`, `onclick` and `oncancel` — which this
	component owns — beat a consumer's. `onclick` is composed rather than
	overridden (`handleDialogClick` calls `onclickProp` first).
-->
<dialog
	bind:this={dialogEl}
	id={idProp ?? dialogId}
	{...theme}
	class={cx(theme.class, dialogAttrs.class, className)}
	style={mergeStyle(dialogAttrs.style, styleProp as string | undefined)}
	{...rest}
	aria-label={label ?? (hasStringHeader ? (header as string) : t('@astryx.mobileNav.navigation'))}
	onclick={handleDialogClick}
	oncancel={handleCancel}
>
	<!--
		`LayerDepthProvider` renders no element — it publishes this drawer's depth
		so anything opened from inside it registers on the dismissal stack as
		nested, and takes an Escape press ahead of the drawer.
	-->
	<LayerDepthProvider>
		<ModalAnnounceProvider dialogRef={() => dialogEl ?? null} {isOpen}>
			<!-- Drawer panel — tabindex so showModal() focuses the drawer, not the close button -->
			<div
				tabindex="-1"
				{...drawerTheme}
				class={cx(drawerTheme.class, drawerAttrs.class)}
				style={drawerAttrs.style}
			>
				<!-- Header — content + close button -->
				<div class={headerAttrs.class} style={headerAttrs.style}>
					{#if hasStringHeader}
						<!--
						The inset rides the `Heading`'s own `xstyle`, as upstream's
						`<Heading level={2} xstyle={styles.headerText}>` does (#4775). It used
						to be a wrapper `<span>` here, which put an element in the drawer
						header that upstream's DOM does not have.
					-->
						<Heading level={2} xstyle={mobileNavHeaderTextStyle}>{header as string}</Heading>
					{:else if header != null}
						{@render (header as Snippet)()}
					{/if}
					<Button
						variant="ghost"
						label={t('@astryx.mobileNav.closeNavigation')}
						icon={closeIcon}
						onclick={() => onOpenChange(false)}
						isIconOnly
					/>
				</div>

				<!-- Scrollable content -->
				<div class={contentAttrs.class} style={contentAttrs.style}>
					{@render children()}
				</div>
			</div>
		</ModalAnnounceProvider>
	</LayerDepthProvider>
</dialog>
