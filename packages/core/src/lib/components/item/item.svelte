<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { BaseProps } from '../../base-props.js';
	import type { LinkComponentType } from '../link/types.js';
	import {
		swipeHostOf,
		type ItemSwipeActionVariant,
		type ItemSwipeBehavior,
		type Swipe,
		type SwipeBridge
	} from '../swipe/swipe-host.js';
	import type { ItemAlign, ItemDensity, ItemLayout } from './item.stylex.js';
	import type { ItemSwipeAction, ItemSwipeActions } from './item-swipe-types.js';

	export type { ItemSwipeAction, ItemSwipeActions, ItemSwipeActionVariant, ItemSwipeBehavior };

	/**
	 * `onclick` is omitted from `BaseProps` so the narrowed redeclaration below
	 * replaces it. `label`/`description` are `string | Snippet` because a *string*
	 * label opts into single-line truncation automatically (upstream branches on
	 * `typeof label === 'string'`); the other slots are element content, so plain
	 * `Snippet`.
	 */
	export interface ItemProps extends Omit<BaseProps<HTMLElement>, 'onclick'> {
		/**
		 * The root element, for a caller that measures or names the row.
		 * Upstream's `ref`; bindable here, as `InfoTip`'s and `Drawer`'s are.
		 */
		ref?: HTMLElement | null;
		/**
		 * What the root renders as: an HTML element, or a component for a caller
		 * that needs the root to be something else. A menu row that navigates
		 * passes the application's link component here, so the row's root IS the
		 * anchor and a modified or middle click keeps the browser's meaning.
		 *
		 * Give a component only when the row carries a `role`, so the parent owns
		 * keyboard access and the row adds no second tab stop; and only when no
		 * interactive node sits in `startContent` or `endContent`, since a control
		 * nested inside an anchor is invalid.
		 * @default 'div'
		 */
		as?: 'div' | 'li' | 'span' | LinkComponentType;
		/** Leading marker (a bullet, number, radio dot) — rendered raw, no wrapper. */
		marker?: Snippet;
		/** Leading content (avatar, icon), wrapped in a fixed-size slot. */
		startContent?: Snippet;
		/** The primary line. A string label single-line-truncates by default. */
		label: string | Snippet;
		/** The secondary line below the label. */
		description?: string | Snippet;
		/** Trailing content (badge, timestamp, chevron), pushed to the end. */
		endContent?: Snippet;
		/**
		 * Vertical alignment of the start/end content slots. `center` centers each
		 * slot on the whole text block; `start` lines up slot tops with the text's
		 * top; `first-line` centers each slot on the label's first line, so a small
		 * mark (a status dot, a radio, a timestamp) stays level with the first line
		 * of a wrapped label. A slot taller than that line moves the text down.
		 * @default 'center'
		 */
		align?: ItemAlign;
		/**
		 * @default 'balanced'
		 */
		density?: ItemDensity;
		/** Max lines for the label before truncating (`1` = ellipsis, `>1` = clamp). */
		labelLines?: number;
		/** Max lines for the description before truncating. */
		descriptionLines?: number;
		/**
		 * How the label and description sit together. `stacked` puts the description
		 * on its own line below the label; `inline` keeps both on one line, with the
		 * description ellipsizing first, so the row fits a fixed-height host.
		 *
		 * @default 'stacked'
		 */
		layout?: ItemLayout;
		/** Click handler. Makes the item interactive (a `<button>` when no `href`). */
		onclick?: (event: MouseEvent) => void;
		/**
		 * A nested control inside the item (e.g. a checkbox in `startContent`) that
		 * already provides the item's keyboard access and action. When set, the item
		 * becomes an enlarged click/tap target that delegates surface clicks to that
		 * control via the `useClickableContainer` pattern: it renders no invisible
		 * button/anchor, so the row adds no second tab stop (WCAG 4.1.2 — one
		 * focusable control per option). Clicks on the control itself, and on any
		 * other nested interactive element, are left to that element. Mutually
		 * exclusive with `onclick`/`href` — when `interactiveRef` is set those are
		 * ignored (the nested control is the sole action), and a dev warning says so.
		 * While the row is selected, it writes `aria-current` on the control unless
		 * the control has its own marker; a control should not set the row's value
		 * itself, because the row removes it when deselected.
		 *
		 * Upstream takes a `RefObject<HTMLElement | null>` and reads `.current` at
		 * each use; this port takes a **getter**, read at the same points —
		 * the settled `useOutlineFromDOM` / `useChatStreamScroll` translation. Pass
		 * `() => el` over a `$state` binding, so the read stays live across the
		 * control mounting and unmounting.
		 */
		interactiveRef?: () => HTMLElement | null;
		/** Destination. Makes the item a link. */
		href?: string;
		/** Anchor target. */
		target?: '_blank' | '_self';
		/** Anchor rel. Safe tokens are auto-added for `target="_blank"`. */
		rel?: string;
		/**
		 * @default false
		 */
		isHighlighted?: boolean;
		/**
		 * Selected state. Always applies the selected visual styling. When `role`
		 * permits it (option, tab, row, gridcell, columnheader, rowheader,
		 * treeitem) the state is exposed as `aria-selected`; otherwise (e.g. a
		 * listitem or a bare div, where `aria-selected` is invalid ARIA) it falls
		 * back to `aria-current="true"` so assistive tech is still told which item
		 * is selected. A consumer-provided `aria-current` always wins. On an
		 * interactive row (`onclick`, `href` or `interactiveRef`) the marker sits on
		 * the element that takes focus, so a screen reader announces it there.
		 * @default false
		 */
		isSelected?: boolean;
		/**
		 * @default false
		 */
		isDisabled?: boolean;
		/**
		 * The row's swipe actions, configured by one `createSwipe` call. They are
		 * the verbs a sideways drag uncovers on each side, declared as data so the
		 * row paints the panel from them. A finger, a pen or a trackpad's
		 * two-finger swipe drags the row aside and uncovers the side's panel. A
		 * mouse drag and a mouse wheel's notches never do, and a mostly vertical
		 * drag stays the scroller's. The gesture is a touch accelerator and never a
		 * row's only path to a verb.
		 */
		swipe?: Swipe;
		/**
		 * @deprecated Pass `swipe={createSwipe({ leading, trailing })}`;
		 * `astryx upgrade` rewrites it. Still works, with the swipe's current
		 * behavior; ignored when `swipe` is set.
		 */
		swipeActions?: ItemSwipeActions;
		/**
		 * @deprecated Pass `swipeBehavior` in `createSwipe`'s options;
		 * `astryx upgrade` rewrites it. Ignored when `swipe` is set.
		 * @default 'reveal'
		 */
		swipeBehavior?: ItemSwipeBehavior;
	}

	/**
	 * Roles on which WAI-ARIA permits the `aria-selected` attribute.
	 * https://www.w3.org/TR/wai-aria-1.2/#aria-selected
	 */
	const ARIA_SELECTED_ROLES = new Set([
		'option',
		'tab',
		'row',
		'gridcell',
		'columnheader',
		'rowheader',
		'treeitem'
	]);

	/**
	 * The deprecated path's released role gate: roles whose content model permits
	 * interactive descendants, so a swipe panel's buttons may live inside the
	 * row. A row with no role at all qualifies too; `option`, the `menuitem*`
	 * roles and the rest do not. A row given `swipe` is gated by its runtime
	 * (`swipe/create-swipe.ts`).
	 */
	const SWIPE_ROLES = new Set(['listitem']);

	/**
	 * Whether a row serves swipe actions, and so is a stacking context at rest:
	 * its root translates. Swipe actions need a role that permits interactive
	 * descendants, since a swipe panel holds buttons. That is a `listitem`, or
	 * no role at all. A root that is itself a link is not served, nor is a role
	 * that forbids interactive descendants. A disabled row, a row with no entry
	 * on either side, and the enlarged target of a nested control are not served
	 * either. `swipe` wins over the deprecated `swipeActions`. Internal: under a
	 * finger, `ListItem` raises such a row, so its touch band stays above the
	 * rows after it.
	 */
	export function servesSwipeActions({
		swipe,
		swipeActions,
		isDisabled,
		isDelegate,
		isLinkRoot,
		role
	}: {
		readonly swipe?: Swipe | undefined;
		readonly swipeActions: ItemSwipeActions | undefined;
		readonly isDisabled: boolean;
		readonly isDelegate: boolean;
		readonly isLinkRoot: boolean;
		readonly role: string | null | undefined;
	}): boolean {
		if (swipe != null) {
			return (
				swipeHostOf(swipe)?.serves({
					role: role ?? undefined,
					isDisabled,
					isDelegate,
					isLinkRoot
				}) ?? false
			);
		}
		return (
			swipeActions != null &&
			((swipeActions.leading?.length ?? 0) > 0 || (swipeActions.trailing?.length ?? 0) > 0) &&
			!isDisabled &&
			!isDelegate &&
			!isLinkRoot &&
			(role == null || SWIPE_ROLES.has(role))
		);
	}
</script>

<script lang="ts">
	import { cx, mergeStyle } from '../../internal/sx.js';
	import { themeProps } from '../../internal/theme-props.js';
	import { createAttachmentKey } from 'svelte/attachments';
	import {
		useClickableContainer,
		cancelNestedTouchPress
	} from '../../hooks/use-clickable-container.svelte.js';
	import { usePressFeedback } from '../../hooks/use-press-feedback.svelte.js';
	import { useDevWarning } from '../../hooks/use-dev-warning.svelte.js';
	import { computeTargetAndRel } from '../link/compute-target-and-rel.js';
	import { useLinkComponent } from '../link/link-context.svelte.js';
	import LinkElement from '../link/link-element.svelte';
	import {
		focusOwnerGroupProps,
		focusOwnerProps
	} from '../../private-attributes/focus-owner.stylex.js';
	import {
		itemContentAttrs,
		itemDescriptionAttrs,
		itemEndContentAttrs,
		itemInvisibleAnchorAttrs,
		itemInvisibleButtonAttrs,
		itemLabelAttrs,
		itemMarkerContentAttrs,
		itemRootAttrs,
		itemStartContentAttrs
	} from './item.stylex.js';
	import { useItemMarkerColumns } from './item-marker-columns-context.svelte.js';
	import {
		setItemLabel,
		setItemLabelNeeded,
		useItemLabelNeeded
	} from './item-label-context.svelte.js';
	import { setItemTrailing, useItemTrailing } from './item-trailing-context.svelte.js';
	import ItemMarkerColumnsScope from './item-marker-columns-scope.svelte';

	/**
	 * A universal item primitive — the shared "start content + label +
	 * description + end content" row behind list items, menu items, contact rows
	 * and notifications. Static by default; a `href` makes it a link and an
	 * `onclick` makes it a button, with the whole row clickable but inner
	 * controls left to fire on their own.
	 *
	 * @example
	 * ```svelte
	 * <Item label="Ada Lovelace" description="Engineer" onclick={select}>
	 *   {#snippet startContent()}<Avatar name="Ada Lovelace" size="sm" />{/snippet}
	 *   {#snippet endContent()}<Badge label={3} />{/snippet}
	 * </Item>
	 * ```
	 */
	let {
		as = 'div',
		ref = $bindable(null),
		marker,
		startContent,
		label,
		description,
		endContent,
		align = 'center',
		density = 'balanced',
		labelLines,
		descriptionLines,
		layout = 'stacked',
		onclick,
		interactiveRef,
		href,
		target: targetFromProps,
		rel: relFromProps,
		isHighlighted = false,
		isSelected = false,
		isDisabled = false,
		swipe,
		swipeActions,
		swipeBehavior,
		xstyle,
		class: className,
		style: styleProp,
		role,
		onpointerdown,
		onkeydown,
		...rest
	}: ItemProps = $props();

	const labelElementId = $props.id();
	// A control the row adds after the slots, unwrapped
	// (`ItemTrailingContext`): a List row's reorder handle when the row has no
	// end content. Read before Item resets the context for what it renders.
	const needsLabelId = useItemLabelNeeded();
	const trailing = useItemTrailing();

	const resolveLink = useLinkComponent();
	const linkResolved = $derived(resolveLink());

	let rootEl = $state<HTMLElement | null>(null);
	// The root element, published through the bindable `ref`.
	$effect(() => {
		if (ref !== rootEl) {
			ref = rootEl;
		}
	});
	/** The row's own invisible action, so a press on it keeps the row's press. */
	let actionButton = $state<HTMLElement | null>(null);
	let actionLink = $state<HTMLElement | null>(null);

	// The row paints its press, so the document-level controller marks it and
	// writes `data-astryx-press` here.
	const pressable = usePressFeedback();

	// Delegation mode: the row is an enlarged click/tap target for a nested
	// control (e.g. a checkbox) that owns the keyboard access and action. The
	// control is the row's only tab stop; the row proxies surface clicks to it.
	const isDelegate = $derived(interactiveRef != null);

	// Only the click handler is taken: `onmouseup` handles middle-click `href`
	// navigation, which delegation mode never has (`href` is ignored here).
	//
	// `container` is withheld — not merely `disabled` — outside delegation mode,
	// and that guard is load-bearing rather than tidiness: the hook's `$effect`
	// stamps `data-pressable-container` on whatever container it is handed
	// regardless of `disabled`, and that attribute is itself in
	// `INTERACTIVE_SELECTORS`. Stamping every `Item` would make an enclosing
	// clickable container treat plain rows as interactive and stop forwarding
	// clicks through them. Upstream gets the same guard for free: its
	// `containerRef` is only attached to the root element when `isDelegate`.
	const delegated = useClickableContainer(() => ({
		container: isDelegate ? rootEl : null,
		interactive: interactiveRef?.() ?? null,
		disabled: isDisabled
	}));

	useDevWarning(
		'Item',
		'`interactiveRef` is mutually exclusive with `onclick`/`href`. In ' +
			'delegation mode the row only forwards clicks to the referenced control, ' +
			'so `onclick`/`href` are ignored. Drop one of them.',
		() => isDelegate && (onclick != null || href != null)
	);

	const isInteractive = $derived(onclick != null || href != null || isDelegate);
	// A caller-provided role means a parent owns keyboard access — put onclick on
	// the root, skip the invisible button/anchor, and drop the disabled dim.
	const hasParentRole = $derived(role != null);
	// The root is whatever `as` says it is. A caller that passed a link component
	// means the root itself is the anchor, so the address rides it and the
	// invisible anchor below is not rendered.
	const isLinkRoot = $derived(typeof as !== 'string' && href != null);
	const hasStateFill = $derived(isHighlighted || isSelected);
	// A row with its own action runs it from anywhere on its surface, so it is
	// also the row a nested control's press must not paint. A link root runs its
	// action as the root element itself, so it is not one of these.
	const hasOwnAction = $derived((onclick != null || href != null) && !hasParentRole && !isLinkRoot);

	// The bridge the swipe layer fills, on a row given `swipe` and on the
	// deprecated path. It is empty until the layer has mounted, when the
	// forwarder below does nothing.
	let swipeBridge: SwipeBridge | null = null;
	function setSwipeBridge(bridge: SwipeBridge | null): void {
		swipeBridge = bridge;
	}
	// Swipe actions given as `swipe`: the row hands the runtime its facts and its
	// key bridge, and renders what it gets back. Whether the row is served, and
	// everything it is served with, is the runtime's.
	const swipeAttachment = $derived(
		swipe != null
			? (swipeHostOf(swipe)?.attach(
					{ role: role ?? undefined, isDisabled, isDelegate, isLinkRoot },
					setSwipeBridge
				) ?? null)
			: null
	);

	// The deprecated path, as released, for the deprecated `swipeActions` and
	// `swipeBehavior`. `swipe` wins over them.
	const deprecatedSwipe = $derived(swipe == null ? swipeActions : undefined);
	const deprecatedLeading = $derived(deprecatedSwipe?.leading ?? []);
	const deprecatedTrailing = $derived(deprecatedSwipe?.trailing ?? []);
	const hasDeprecatedSwipe = $derived(
		servesSwipeActions({
			swipe: undefined,
			swipeActions: deprecatedSwipe,
			isDisabled,
			isDelegate,
			isLinkRoot,
			role
		})
	);
	useDevWarning(
		'Item',
		'`swipeBehavior="commit"` fires no entry on a side with two or more ' +
			'entries. Give a committing side one entry, or use ' +
			'`swipeBehavior="reveal"`.',
		() =>
			hasDeprecatedSwipe &&
			swipeBehavior === 'commit' &&
			(deprecatedLeading.length > 1 || deprecatedTrailing.length > 1)
	);
	useDevWarning(
		'Item',
		'`swipe` is set, so the deprecated `swipeActions` and `swipeBehavior` are ignored.',
		() => swipe != null && (swipeActions != null || swipeBehavior != null)
	);

	// `aria-selected` is only valid on the roles WAI-ARIA 1.2 permits it on, so a
	// plain `listitem` or bare `div` carrying it was invalid ARIA. For those,
	// selection is conveyed via `aria-current` — valid on any element — so the
	// state still reaches AT. Written after `{...rest}` so it defers to a
	// consumer-provided `aria-current`. The selected *styling* is unconditional
	// either way.
	const allowsAriaSelected = $derived(role != null && ARIA_SELECTED_ROLES.has(role));
	const ariaCurrent = $derived(
		rest['aria-current'] ?? (isSelected && !allowsAriaSelected ? true : undefined)
	);
	// A screen reader announces the marker on the element that takes focus. On
	// an interactive row that is the row's own button or link, or the control
	// it delegates to. A row whose root takes focus (a parent role, a link
	// root) keeps the marker on the root.
	const currentOnFocusTarget = $derived(
		!hasParentRole && !isLinkRoot && (isDelegate || href != null || onclick != null)
	);
	const controlCurrent = $derived(
		ariaCurrent === false || ariaCurrent === 'false' ? undefined : ariaCurrent
	);
	// Syncs `aria-current` on the caller's delegated control, a DOM node the row
	// does not render and cannot see mount or change. Marks it while it has no
	// marker; cleanup removes only the value the row wrote.
	$effect(() => {
		const control = interactiveRef?.();
		if (
			!isDelegate ||
			!currentOnFocusTarget ||
			control == null ||
			controlCurrent === undefined ||
			control.hasAttribute('aria-current')
		) {
			return;
		}
		const written = String(controlCurrent);
		control.setAttribute('aria-current', written);
		return () => {
			if (control.getAttribute('aria-current') === written) {
				control.removeAttribute('aria-current');
			}
		};
	});

	const targetAndRel = $derived(computeTargetAndRel(targetFromProps, relFromProps));

	const isStringLabel = $derived(typeof label === 'string');
	const isStringDescription = $derived(typeof description === 'string');

	const theme = $derived(
		themeProps('item', {
			density,
			align,
			highlighted: isHighlighted ? 'highlighted' : null,
			selected: isSelected ? 'selected' : null,
			disabled: isDisabled ? 'disabled' : null
		})
	);
	const rootAttrs = $derived(
		itemRootAttrs(
			density,
			align,
			{
				isInteractive,
				isHighlighted,
				isSelected,
				isDisabled,
				isDelegate,
				hasStateFill,
				hasParentRole,
				isLinkRoot,
				swipeRootStyle: swipeAttachment?.rootStyle,
				hasDeprecatedSwipe
			},
			xstyle
		)
	);
	// Inline rows are one line by definition, so the description always ellipsizes
	// there — a snippet description cannot wrap the row open. With no description
	// there is nothing to inline, so the layout falls back to stacked.
	const isInline = $derived(layout === 'inline' && description != null);
	// Only a row with a control that is named after its label gives the label
	// element an id (ItemLabelNeededContext).
	const publishedLabelID = $derived(needsLabelId() && label != null ? labelElementId : null);
	// Item resets these for what it renders, so a nested Item never inherits
	// its parent's trailing control or label id.
	setItemLabel(() => publishedLabelID);
	setItemLabelNeeded(() => false);
	setItemTrailing(() => null);
	const labelAttrs = $derived(itemLabelAttrs(labelLines, isStringLabel, isInline));
	const descAttrs = $derived(itemDescriptionAttrs(descriptionLines, isStringDescription, isInline));
	const contentAttrs = $derived(itemContentAttrs(isDisabled, isInline));
	const buttonAttrs = $derived(itemInvisibleButtonAttrs(isDisabled, isInline));
	const anchorAttrs = $derived(itemInvisibleAnchorAttrs(isDisabled, isInline));
	const startAttrs = $derived(itemStartContentAttrs(align));
	const endAttrs = $derived(itemEndContentAttrs(isDisabled, align));
	// A numbered List row asks for two subgrid cells: the marker and one content
	// cell beside it. Every other row keeps its flat flex children.
	const markerColumns = useItemMarkerColumns();
	const wantsMarkerColumns = $derived(markerColumns());
	const markerContentAttrs = $derived(itemMarkerContentAttrs(align));
	/** Item resets the request for what it renders; see the scope component. */
	const noMarkerColumns = () => false;

	// A disabled row's anchor has no destination, so no activation path can
	// navigate, while keeping the link role and skipping the router link
	// component.
	const resolvedLinkComponent = $derived(isDisabled ? 'a' : linkResolved.component);
	const anchorProps = $derived({
		...(isDisabled
			? { role: 'link', 'aria-disabled': true, tabindex: 0 }
			: {
					href,
					...(linkResolved.isNative ? {} : { to: href }),
					target: targetAndRel.target,
					rel: targetAndRel.rel
				}),
		'aria-current': ariaCurrent,
		...focusOwnerProps,
		class: anchorAttrs.class,
		style: anchorAttrs.style,
		[createAttachmentKey()]: (node: HTMLElement) => {
			actionLink = node;
		}
	});

	// The address rides the root itself when `as` is a caller's link component.
	// A disabled row keeps its place in the tree but goes nowhere.
	const linkRootProps = $derived(
		isLinkRoot
			? {
					href: isDisabled ? undefined : href,
					target: isDisabled ? undefined : targetAndRel.target,
					rel: isDisabled ? undefined : targetAndRel.rel
				}
			: null
	);

	function handleContainerClick(e: MouseEvent): void {
		if (isDisabled) {
			return;
		}
		// A click that landed on an inner control fires that control only, not the row.
		if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) {
			return;
		}
		onclick?.(e);
	}

	/**
	 * A finger press that starts on a nested control does not run this row's
	 * action, so it must not paint the row either. A mouse keeps the row's
	 * `:active` and is left alone.
	 */
	function handlePointerDown(
		event: PointerEvent & { currentTarget: EventTarget & HTMLElement }
	): void {
		onpointerdown?.(event);
		if (!hasOwnAction || isDisabled) {
			return;
		}
		cancelNestedTouchPress(event, event.currentTarget, href != null ? actionLink : actionButton);
	}

	function handleKeyDown(
		event: KeyboardEvent & { currentTarget: EventTarget & HTMLElement }
	): void {
		onkeydown?.(event);
		swipeBridge?.onKeyDown(event);
	}

	const primaryOnClick = $derived(
		isDelegate
			? delegated.onclick
			: hasParentRole
				? onclick
				: isInteractive
					? handleContainerClick
					: undefined
	);

	// `as` may be a caller's link component: its root must still be reachable
	// for delegation and the gesture. The attachment rides the props bag and a
	// component that spreads its props onto an element applies it there.
	const rootAttachKey = createAttachmentKey();
	function attachRoot(node: HTMLElement): () => void {
		rootEl = node;
		return () => {
			if (rootEl === node) {
				rootEl = null;
			}
		};
	}

	const hasSwipe = $derived(swipeAttachment != null || hasDeprecatedSwipe);

	const rootProps = $derived({
		...rest,
		...(linkRootProps ?? {}),
		'aria-selected': (allowsAriaSelected && isSelected) || undefined,
		'aria-current': currentOnFocusTarget ? undefined : ariaCurrent,
		'aria-disabled': isDisabled || undefined,
		...(isInteractive ? pressable : undefined),
		...theme,
		class: cx(theme.class, rootAttrs.class, className),
		style: mergeStyle(rootAttrs.style, styleProp as string | undefined),
		role,
		onclick: primaryOnClick,
		onpointerdown: handlePointerDown,
		onkeydown: hasSwipe ? handleKeyDown : onkeydown
	});
</script>

{#snippet labelAndDescription()}
	<span id={publishedLabelID ?? undefined} class={labelAttrs.class} style={labelAttrs.style}>
		{#if typeof label === 'function'}{@render label()}{:else}{label}{/if}
	</span>
	{#if description != null}
		<span class={descAttrs.class} style={descAttrs.style}>
			{#if typeof description === 'function'}{@render description()}{:else}{description}{/if}
		</span>
	{/if}
{/snippet}

{#snippet content()}
	{#if startContent != null}
		<span class={startAttrs.class} style={startAttrs.style}>{@render startContent()}</span>
	{/if}

	{#if hasParentRole || isDelegate}
		<!--
			Delegation mode (and parent-role mode) put the label in a plain span:
			keyboard access lives on the nested control, so no invisible
			button/anchor is rendered and the row adds no second tab stop.
		-->
		<span class={contentAttrs.class} style={contentAttrs.style}>
			{@render labelAndDescription()}
		</span>
	{:else if href != null && !isLinkRoot}
		<LinkElement component={resolvedLinkComponent} props={anchorProps}>
			{@render labelAndDescription()}
		</LinkElement>
	{:else if onclick != null}
		<button
			type="button"
			bind:this={actionButton}
			aria-current={ariaCurrent}
			aria-disabled={isDisabled || undefined}
			onclick={isDisabled
				? (event) => {
						event.preventDefault();
						event.stopPropagation();
					}
				: onclick}
			onkeydown={isDisabled
				? (event) => {
						if (event.key === 'Enter' || event.key === ' ') {
							event.preventDefault();
						}
					}
				: undefined}
			{...focusOwnerProps}
			class={buttonAttrs.class}
			style={buttonAttrs.style}
		>
			{@render labelAndDescription()}
		</button>
	{:else}
		<span class={contentAttrs.class} style={contentAttrs.style}>
			{@render labelAndDescription()}
		</span>
	{/if}

	{#if endContent != null}
		<span class={endAttrs.class} style={endAttrs.style}>{@render endContent()}</span>
	{/if}

	{@const tail = trailing()}
	{#if tail != null}
		{@render tail()}
	{/if}
{/snippet}

{#snippet rootContent()}
	<ItemMarkerColumnsScope columns={noMarkerColumns}>
		{#if marker}{@render marker()}{/if}
		{#if marker != null && wantsMarkerColumns}
			<span
				{...focusOwnerGroupProps}
				class={markerContentAttrs.class}
				style={markerContentAttrs.style}
			>
				{@render content()}
			</span>
		{:else}
			{@render content()}
		{/if}
	</ItemMarkerColumnsScope>
	{#if swipeAttachment != null}
		{@const SwipeLayer = swipeAttachment.Layer}
		<SwipeLayer {...swipeAttachment.layerProps} />
	{/if}
	{#if hasDeprecatedSwipe}
		<!--
			The released loader: the deprecated `swipeActions` load the gesture and
			the panels the first time a row has them. `{#await}` with no pending
			branch is upstream's `Suspense fallback={null}`.
		-->
		{#await import('../swipe/swipe-actions-layer.svelte') then { default: DeprecatedSwipeLayer }}
			<DeprecatedSwipeLayer
				onBridge={setSwipeBridge}
				leading={deprecatedLeading}
				trailing={deprecatedTrailing}
				behavior={swipeBehavior ?? 'reveal'}
			/>
		{/await}
	{/if}
{/snippet}

{#if typeof as === 'string'}
	<svelte:element this={as} bind:this={rootEl} {...rootProps}>
		{@render rootContent()}
	</svelte:element>
{:else}
	<LinkElement component={as} props={{ ...rootProps, [rootAttachKey]: attachRoot }}>
		{@render rootContent()}
	</LinkElement>
{/if}
