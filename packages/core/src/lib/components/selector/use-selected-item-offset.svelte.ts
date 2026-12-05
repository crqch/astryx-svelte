/**
 * Ported from the first half of Astryx's `Selector/hooks.ts`.
 *
 * Upstream keeps both selector hooks in one `hooks.ts`; this port's convention is
 * one unit per kebab-case file, so `useCombobox` sits beside this one in
 * `use-combobox.svelte.ts`. Both are published from the barrel, as upstream's
 * `Selector/index.ts` publishes them.
 *
 * Two translations:
 *
 * **The `RefObject`s become elements.** Upstream takes `listboxRef`/`anchorRef`
 * as `RefObject<T | null>` and reads `.current`; here the options getter returns
 * the elements themselves, the shape `Popover`'s `anchorRef` already settled.
 * That also makes the effect fire when the listbox mounts, which is what
 * upstream's layout effect gets for free from the render that mounts it.
 *
 * **`useIsomorphicLayoutEffect` becomes a plain `$effect`.** Svelte's effects run
 * in a microtask after the DOM is written and before paint, which is the property
 * `useLayoutEffect` exists to buy — the offset is measured and committed without
 * an intervening frame, so the listbox never paints at the unpositioned spot.
 *
 * `$effect.pre` would be wrong, but *not* because the rows would be missing: the
 * layer's content is rendered unconditionally (the Popover API owns visibility),
 * so the options exist from mount and `.pre` would find them. The reason is the
 * mutate-then-observe split — this has to read the **patched** DOM, after
 * `showPopover()` has run imperatively, so `offsetHeight` reflects the box the
 * user is about to see. `.pre` is for geometry read *before* a mutation.
 *
 * `useIsomorphicLayoutEffect`'s own reason to exist — React warns about
 * `useLayoutEffect` during SSR — has no counterpart at all, since Svelte effects
 * simply do not run on the server.
 *
 * The geometry itself is upstream's, and it is deliberately NOT
 * `getBoundingClientRect()` throughout (#4802): a rect includes the popover's
 * entry `scale()`, so the measured error grew with each option's distance from
 * the menu top. `offsetTop`/`offsetParent`/`offsetHeight` are untransformed
 * layout metrics and stay stable while the popover animates.
 */

import { flushSync, untrack } from 'svelte';
import { observeResizeAfterLayout } from '../../internal/shared-resize-observer.js';
import { layoutViewportHeight } from '../../utils/layout-viewport.js';
import { LAYER_KEYBOARD_INSET_PROPERTY } from '../layer/use-layer-keyboard-clearance.js';

// The selected row renders one optical pixel below the closed trigger label at
// the same mathematical center, so compensate before viewport clamping.
const SELECTED_ITEM_OPTICAL_OFFSET = 1;

/**
 * Return an element's document-relative layout top without CSS transforms.
 * `getBoundingClientRect` includes the popover's entry scale, which would make
 * the measured error grow with each option's distance from the menu top.
 */
function getLayoutTop(element: HTMLElement): number {
	let top = 0;
	let current: HTMLElement | null = element;
	while (current) {
		top += current.offsetTop;
		current = current.offsetParent as HTMLElement | null;
	}
	return top;
}

/**
 * Options for `useSelectedItemOffset`. Module-private, as upstream declares it.
 */
interface UseSelectedItemOffsetOptions {
	/** Whether the dropdown is open. Closed resets the offset. */
	isOpen: boolean;
	/** Index of the selected item within the flattened option list, or `-1`. */
	selectedItemIndex: number;
	/** The listbox's id — item ids are derived from it. */
	listboxId: string;
	/** The listbox element, once mounted. Upstream's `listboxRef`. */
	listboxEl: HTMLElement | null | undefined;
	/**
	 * The OUTER trigger container — the element `usePopover` anchors to, not the
	 * shorter inner `<button>`. Upstream's `anchorRef`: measuring from the button
	 * makes every size's selected row land too low.
	 */
	anchorEl: HTMLElement | null | undefined;
}

/** Return value of `useSelectedItemOffset`. Module-private, and named as upstream names it. */
interface UseSelectedItemOffsetResult {
	/** Negative block-start margin, in px, to apply to the layer container. */
	readonly offset: number;
	/** Whether the measurement has run — the listbox stays transparent until it has. */
	readonly isPositioned: boolean;
}

/**
 * Calculates the offset needed to position the dropdown so that the selected
 * item appears centered over the outer selector control (macOS-style selector).
 *
 * The desired dropdown top is calculated directly from the anchor center and
 * selected-item center, then clamped to the viewport. This preserves the
 * default "selected item over trigger" behavior while letting the menu slide
 * upward near the bottom edge or downward near the top edge instead of being
 * clipped off-screen.
 */
interface SelectedItemPlacement {
	/** The block-start shift, px, from the anchor's bottom to the clamped top. */
	offset: number;
	/** The anchor's bottom edge, viewport px. */
	anchorBottom: number;
	/** The listbox's layout height, px. */
	listboxHeight: number;
	/** The anchor's top edge, viewport px. */
	anchorTop: number;
	/** The listbox's clamped top, viewport px. */
	clampedTop: number;
	/** The layer's margin at the viewport's block end, which the clamp keeps. */
	gutter: number;
	/** Whether the browser placed the layer above its anchor (a flip). */
	isAboveAnchor: boolean;
}

/**
 * Measures where the open list goes so that its selected item sits over the
 * anchor, clamped to the viewport. Returns null when there is nothing to
 * measure.
 */
function measureSelectedItem(
	listbox: HTMLElement | null | undefined,
	anchor: HTMLElement | null | undefined,
	listboxId: string,
	selectedItemIndex: number,
	{ countsLayerGutter = false }: { countsLayerGutter?: boolean } = {}
): SelectedItemPlacement | null {
	if (listbox == null || anchor == null) {
		return null;
	}

	// Find the target item: selected item or first item
	const targetIndex = selectedItemIndex >= 0 ? selectedItemIndex : 0;
	const targetItemId = `${listboxId}-item-${targetIndex}`;
	// Use getElementById - works with special characters without escaping
	const targetItem = document.getElementById(targetItemId);

	if (!targetItem) {
		return null;
	}

	const anchorRect = anchor.getBoundingClientRect();

	// offset* metrics intentionally exclude the popover's entry transform.
	const listboxHeight = listbox.offsetHeight;
	if (listboxHeight <= 0) {
		return null;
	}

	// Item center relative to listbox top. This remains stable even as the
	// popover animates between scale values. scrollTop keeps the calculation
	// correct when a previously scrolled listbox is reopened.
	const itemCenterInListbox =
		getLayoutTop(targetItem) -
		getLayoutTop(listbox) -
		listbox.scrollTop +
		targetItem.offsetHeight / 2;
	const anchorCenter = anchorRect.top + anchorRect.height / 2;

	// Desired top aligns the selected item's center with the anchor center.
	const desiredTop = anchorCenter - itemCenterInListbox - SELECTED_ITEM_OPTICAL_OFFSET;
	const layer = countsLayerGutter ? listbox.closest<HTMLElement>('[popover]') : null;
	let blockEndGutter = 0;
	let isAboveAnchor = false;
	if (layer != null) {
		const layerStyle = getComputedStyle(layer);
		isAboveAnchor = layerStyle.alignSelf.endsWith('self-end');
		blockEndGutter = Math.max(
			0,
			parseFloat(isAboveAnchor ? layerStyle.marginBlockStart : layerStyle.marginBlockEnd) || 0
		);
	}
	const viewportHeight = window.innerHeight;
	const maxTop = Math.max(0, viewportHeight - listboxHeight - blockEndGutter);
	const clampedTop = Math.min(Math.max(desiredTop, 0), maxTop);

	// The layer positions the popover below the outer anchor. Apply a negative
	// block-start margin to the layer container so the listbox top moves from
	// anchorRect.bottom to clampedTop.
	const clampedOffset = Math.max(0, anchorRect.bottom - clampedTop);

	return {
		offset: clampedOffset,
		anchorBottom: anchorRect.bottom,
		listboxHeight,
		anchorTop: anchorRect.top,
		clampedTop,
		gutter: blockEndGutter,
		isAboveAnchor
	};
}

/**
 * Calculates the offset needed to position the dropdown so that the selected
 * item appears centered over the outer selector control (macOS-style selector).
 *
 * The desired dropdown top is calculated directly from the anchor center and
 * selected-item center, then clamped to the viewport. This preserves the
 * default "selected item over trigger" behavior while letting the menu slide
 * upward near the bottom edge or downward near the top edge instead of being
 * clipped off-screen.
 */
export function useSelectedItemOffset(
	options: () => UseSelectedItemOffsetOptions
): UseSelectedItemOffsetResult {
	let offset = $state(0);
	let isPositioned = $state(false);

	function commitPosition(nextOffset: number, nextIsPositioned: boolean): void {
		offset = nextOffset;
		isPositioned = nextIsPositioned;
	}

	$effect(() => {
		const { isOpen, selectedItemIndex, listboxId, listboxEl, anchorEl } = options();

		if (!isOpen) {
			// Reset offset when closed
			commitPosition(0, false);
			return;
		}

		const placement = measureSelectedItem(listboxEl, anchorEl, listboxId, selectedItemIndex);
		commitPosition(placement?.offset ?? 0, true);
	});

	return {
		get offset() {
			return offset;
		},
		get isPositioned() {
			return isPositioned;
		}
	};
}

interface SelectedItemOverlayMargin {
	readonly marginBlockStart: string | undefined;
	readonly isPositioned: boolean;
	/**
	 * Measures the margin again. The layer runtime calls it after a scroll stop
	 * places the list afresh, because the browser may then have flipped it.
	 */
	readonly remeasure: () => void;
}

/**
 * Selector's own overlay margin: `useSelectedItemOffset`'s shift, or more
 * while a software keyboard is up.
 */
export function useSelectedItemOverlayMargin(
	options: () => UseSelectedItemOffsetOptions
): SelectedItemOverlayMargin {
	let marginBlockStart = $state<string>();
	let isPositioned = $state(false);
	let listboxResizes = $state(0);

	function remeasure(): void {
		flushSync(() => {
			listboxResizes += 1;
		});
	}

	$effect(() => {
		const { isOpen, listboxEl } = options();
		if (!isOpen || listboxEl == null) {
			return;
		}
		const stop = observeResizeAfterLayout(listboxEl, () => {
			flushSync(() => {
				listboxResizes += 1;
			});
		});
		return stop ?? undefined;
	});

	$effect(() => {
		void listboxResizes;
		const { isOpen, selectedItemIndex, listboxId, listboxEl, anchorEl } = options();
		const placement = isOpen
			? measureSelectedItem(listboxEl, anchorEl, listboxId, selectedItemIndex, {
					countsLayerGutter: true
				})
			: null;
		let belowAnchor: string | undefined;
		let aboveAnchor: string | undefined;
		if (placement != null) {
			const { offset, anchorTop, anchorBottom, listboxHeight, gutter, clampedTop } = placement;
			const viewport = layoutViewportHeight(window);
			const room = viewport - listboxHeight - anchorBottom;
			belowAnchor = `min(${-offset}px, max(${-anchorBottom}px, calc(${room}px - var(${LAYER_KEYBOARD_INSET_PROPERTY}, ${room}px))))`;
			const flipped = anchorTop - clampedTop - listboxHeight;
			const keyboardEnd = anchorTop - viewport;
			aboveAnchor = `min(${anchorTop - listboxHeight - gutter}px, max(${flipped}px, calc(${keyboardEnd}px + var(${LAYER_KEYBOARD_INSET_PROPERTY}, 0px))))`;
		}
		const isFlippedWhileOpen = placement?.isAboveAnchor === true;
		const previous = untrack(() => marginBlockStart);
		marginBlockStart = previous != null && isFlippedWhileOpen ? aboveAnchor : belowAnchor;
		isPositioned = isOpen;
	});

	return {
		get marginBlockStart() {
			return marginBlockStart;
		},
		get isPositioned() {
			return isPositioned;
		},
		remeasure
	};
}
