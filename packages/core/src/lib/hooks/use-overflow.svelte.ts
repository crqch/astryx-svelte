import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { observeResize, unobserveResize } from '../internal/shared-resize-observer.js';
import { devWarn } from '../utils/dev-warning.js';
import { layoutSize, screenScale, type ScreenScaleTolerance } from '../utils/hit-area.js';
import { computeOverflow } from './compute-overflow.js';

/**
 * Horizontal overflow measurement, ported from Astryx's `hooks/useOverflow.ts`.
 *
 * All the items are rendered once into a hidden measurement container; the hook
 * reads their widths and works out how many fit in the visible container, so a
 * list collapses without ever flickering. A `ResizeObserver` recalculates when
 * the container changes size.
 *
 * The measurement container should hold the items followed by the overflow
 * indicator, if there is one — it is identified by being the extra child past
 * `itemCount`, and its width is reserved on every step but the last.
 *
 * Upstream returns two **ref callbacks**; both become attachments, which have
 * the same attach/replace/detach lifecycle. `useIsomorphicLayoutEffect` — one of
 * the modules `port/research/06` records as obviated — is a plain `$effect` here: it
 * exists upstream only to avoid React's SSR warning about `useLayoutEffect`, and
 * effects do not run during SSR at all in Svelte.
 *
 * The fit/clamp/row-packing math itself lives in the pure `compute-overflow.ts`
 * module, as upstream's does — it holds no DOM, so it is unit-tested directly in
 * the server project rather than through a rendered component.
 */

export interface UseOverflowOptions {
	/**
	 * Gap between items in pixels. Used in width calculations.
	 * @default 0
	 */
	gap?: number;

	/**
	 * Minimum number of items to always show, even if they don't fit.
	 * @default 0
	 */
	minVisibleItems?: number;

	/**
	 * Maximum number of items to ever show, even if they all fit. The ceiling
	 * partner to `minVisibleItems`. `undefined` means no cap. When it is less
	 * than `minVisibleItems`, the floor wins and a dev-only warning is emitted.
	 * @default undefined
	 */
	maxVisibleItems?: number;

	/**
	 * Wrap items across up to this many rows before collapsing the rest into the
	 * overflow indicator. `undefined` (or `1`) keeps the single-line behaviour.
	 * A number, not a boolean: unbounded wrapping is a plain flex-wrap layout,
	 * not overflow collapse. Assumes uniform row height.
	 * @default undefined
	 */
	maxRows?: number;

	/**
	 * Which end to collapse items from.
	 * @default 'end'
	 */
	collapseFrom?: 'start' | 'end';

	/**
	 * Which element to observe for overflow calculations.
	 * - `'observeSelf'`: uses the container's own width (default)
	 * - `'observeParent'`: observes the container's parent element for
	 *   resize and uses the parent's content width. This allows the
	 *   visible container to remain content-sized while still detecting
	 *   available space for grow-back. Siblings that don't fit alongside
	 *   the items can wrap and be clipped by the parent's overflow.
	 * @default 'observeSelf'
	 */
	behavior?: 'observeParent' | 'observeSelf';
}

export interface UseOverflowReturn {
	/** Attach to the visible container element. */
	readonly attachContainer: Attachment<HTMLElement>;
	/** Attach to the hidden measurement container. */
	readonly attachMeasure: Attachment<HTMLElement>;
	/** Number of items that fit in the visible container */
	readonly visibleCount: number;
	/** Whether any items are overflowing */
	readonly hasOverflow: boolean;
	/** Number of rows the visible items occupy (1 for the single-line path). */
	readonly rows: number;
	/** Measured max item height in pixels; used to size the multi-row container. */
	readonly rowHeight: number;
}

/**
 * A single-row list's inline bounds, from the measure copy.
 */
export interface OverflowInlineBounds {
	collapsed: number;
	rendered: number;
	/** The list's own inline padding and border. */
	chrome: number;
	/**
	 * Whether the list's parent lays it out in a flex row, where its width
	 * would otherwise follow its shown (folded) content.
	 */
	inFlexRow: boolean;
}

const NO_INLINE_BOUNDS: OverflowInlineBounds = {
	collapsed: 0,
	rendered: 0,
	chrome: 0,
	inFlexRow: false
};

function isFlexRow(parent: Element | null): boolean {
	if (parent == null) {
		return false;
	}
	const style = getComputedStyle(parent);
	return (
		(style.display === 'flex' || style.display === 'inline-flex') &&
		style.flexDirection.startsWith('row')
	);
}

function exactWidth(element: HTMLElement, scale: number): number {
	if (scale !== 1) {
		const layout = layoutSize(element)?.width ?? 0;
		if (layout > 0) {
			return layout + 0.5 * 10 ** (Math.floor(Math.log10(layout)) - 5);
		}
	}
	const width = element.getBoundingClientRect().width;
	return width > 0 ? width / scale : element.offsetWidth;
}

const INLINE_SCALE_TOLERANCE: ScreenScaleTolerance = { pixels: 0, ratio: 6e-6 };

function inlineBoundsOf(
	widths: ReadonlyArray<number>,
	indicatorWidth: number,
	gap: number,
	minVisibleItems: number,
	collapseFrom: 'start' | 'end',
	maxVisibleItems: number | undefined,
	chrome: number,
	inFlexRow: boolean
): OverflowInlineBounds {
	const span = (set: ReadonlyArray<number>) =>
		set.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, set.length - 1);
	const kept = Math.min(minVisibleItems, widths.length);
	const keptWidths =
		collapseFrom === 'end' ? widths.slice(0, kept) : widths.slice(widths.length - kept);
	const folds = kept < widths.length;
	const collapsed = folds
		? span(keptWidths) + (keptWidths.length > 0 ? gap : 0) + indicatorWidth
		: span(widths);
	const allowed = Math.max(kept, Math.min(maxVisibleItems ?? widths.length, widths.length));
	const allowedWidths =
		collapseFrom === 'end' ? widths.slice(0, allowed) : widths.slice(widths.length - allowed);
	const capped = allowed < widths.length && indicatorWidth > 0;
	const rendered =
		span(allowedWidths) + (capped ? (allowedWidths.length > 0 ? gap : 0) + indicatorWidth : 0);
	return {
		collapsed: Math.ceil(collapsed),
		rendered,
		chrome,
		inFlexRow
	};
}

/**
 * Manages horizontal overflow of a list of items.
 *
 * @example
 * ```svelte
 * <script lang="ts">
 *   const overflow = useOverflow(() => items.length, () => ({ gap: 8 }));
 * </script>
 *
 * <div {@attach overflow.attachContainer}>
 *   {#each items.slice(0, overflow.visibleCount) as item}…{/each}
 * </div>
 * <div {@attach overflow.attachMeasure} aria-hidden="true">…</div>
 * ```
 */
export function useOverflow(
	itemCount: () => number,
	options: () => UseOverflowOptions = () => ({})
): UseOverflowReturn {
	const internal = useOverflowInternal(itemCount, options, () => ({ tracksRows: true }));
	return {
		attachContainer: internal.attachContainer,
		attachMeasure: internal.attachMeasure,
		get visibleCount() {
			return internal.visibleCount;
		},
		get hasOverflow() {
			return internal.hasOverflow;
		},
		get rows() {
			return internal.rows;
		},
		get rowHeight() {
			return internal.rowHeight;
		}
	};
}

export interface UseOverflowInternalConfig {
	tracksRows: boolean;
	tracksInlineBounds?: boolean;
	onMeasure?: () => void;
	gapToken?: string;
}

export interface UseOverflowInternalReturn extends UseOverflowReturn {
	readonly inlineBounds: OverflowInlineBounds;
	readonly remeasure: () => void;
}

export function useOverflowInternal(
	itemCount: () => number,
	options: () => UseOverflowOptions,
	config: () => UseOverflowInternalConfig
): UseOverflowInternalReturn {
	let visibleCount = $state(itemCount());
	let rows = $state(1);
	let rowHeight = $state(0);
	let inlineBounds = $state<OverflowInlineBounds>(NO_INLINE_BOUNDS);

	let containerEl: HTMLElement | null = null;
	let measureEl: HTMLElement | null = null;
	let observedEl: HTMLElement | null = null;
	let observedParentEl: HTMLElement | null = null;

	function calculate(): void {
		const container = containerEl;
		const measure = measureEl;
		if (!container || !measure) {
			return;
		}

		const count = itemCount();
		const {
			gap = 0,
			minVisibleItems = 0,
			maxVisibleItems,
			maxRows,
			collapseFrom = 'end',
			behavior = 'observeSelf'
		} = options();
		const { tracksRows, tracksInlineBounds = false, onMeasure, gapToken } = config();
		const observeParent = behavior === 'observeParent';

		let availableWidth: number;

		if (observeParent && container.parentElement) {
			const parent = container.parentElement;
			const parentStyle = getComputedStyle(parent);
			availableWidth =
				parent.clientWidth -
				parseFloat(parentStyle.paddingLeft) -
				parseFloat(parentStyle.paddingRight);
		} else {
			availableWidth = container.offsetWidth;
		}

		const gapPx =
			gapToken != null ? Number.parseFloat(getComputedStyle(measure).columnGap) || 0 : gap;

		const allChildren = Array.from(measure.children) as HTMLElement[];

		const hasIndicator = allChildren.length > count;
		const children = hasIndicator ? allChildren.slice(0, count) : allChildren;
		const indicatorWidth = hasIndicator ? allChildren[allChildren.length - 1].offsetWidth : 0;

		if (children.length === 0) {
			visibleCount = 0;
			if (tracksRows) {
				rows = 0;
			}
			if (tracksInlineBounds) {
				inlineBounds = NO_INLINE_BOUNDS;
			}
			onMeasure?.();
			return;
		}

		let widths = children.map((child) => child.offsetWidth);
		let fitIndicatorWidth = indicatorWidth;
		let chrome = 0;
		if (tracksInlineBounds) {
			const style = getComputedStyle(container);
			const px = (value: string) => parseFloat(value) || 0;
			chrome =
				px(style.paddingLeft) +
				px(style.paddingRight) +
				px(style.borderLeftWidth) +
				px(style.borderRightWidth);
		}
		const scale = tracksInlineBounds
			? screenScale(container, container.getBoundingClientRect(), INLINE_SCALE_TOLERANCE).x
			: 1;
		const exact = (element: HTMLElement) => exactWidth(element, scale);
		if (tracksInlineBounds && !observeParent) {
			widths = children.map(exact);
			fitIndicatorWidth = hasIndicator ? exact(allChildren[allChildren.length - 1]) : 0;
			availableWidth = exact(container) - chrome + 0.05;
		}
		if (tracksInlineBounds) {
			const bounds = inlineBoundsOf(
				children.map(exact),
				hasIndicator ? exact(allChildren[allChildren.length - 1]) : 0,
				gapPx,
				minVisibleItems,
				collapseFrom,
				maxVisibleItems,
				chrome,
				!observeParent && isFlexRow(container.parentElement)
			);
			if (
				inlineBounds.collapsed !== bounds.collapsed ||
				inlineBounds.rendered !== bounds.rendered ||
				inlineBounds.chrome !== bounds.chrome ||
				inlineBounds.inFlexRow !== bounds.inFlexRow
			) {
				inlineBounds = bounds;
			}
		}

		const measuredRowHeight = children.reduce(
			(max, child) => Math.max(max, child.offsetHeight || 0),
			0
		);

		const result = computeOverflow({
			widths,
			gap: gapPx,
			availableWidth,
			indicatorWidth: fitIndicatorWidth,
			minVisibleItems,
			maxVisibleItems,
			maxRows,
			collapseFrom
		});

		visibleCount = result.visibleCount;
		if (tracksRows) {
			rows = result.rows;
			rowHeight = measuredRowHeight;
		}
		onMeasure?.();
	}

	const attachContainer: Attachment<HTMLElement> = (element) =>
		untrack(() => {
			containerEl = element;

			if (observedEl) {
				unobserveResize(observedEl);
				observedEl = null;
			}
			if (observedParentEl) {
				unobserveResize(observedParentEl);
				observedParentEl = null;
			}

			const observeParent = options().behavior === 'observeParent';
			const { tracksInlineBounds = false } = config();
			const target = observeParent && element.parentElement ? element.parentElement : element;
			observeResize(target, calculate);
			observedEl = target;

			if (!observeParent && tracksInlineBounds && element.parentElement != null) {
				observeResize(element.parentElement, calculate);
				observedParentEl = element.parentElement;
			}

			return () => {
				if (observedEl) {
					unobserveResize(observedEl);
					observedEl = null;
				}
				if (observedParentEl) {
					unobserveResize(observedParentEl);
					observedParentEl = null;
				}
				containerEl = null;
			};
		});

	const attachMeasure: Attachment<HTMLElement> = (element) =>
		untrack(() => {
			measureEl = element;
			calculate();

			return () => {
				measureEl = null;
			};
		});

	$effect(() => {
		itemCount();
		options();
		config();
		calculate();
	});

	$effect(() => {
		const observeParent = options().behavior === 'observeParent';
		const { tracksInlineBounds = false } = config();
		const container = containerEl;
		if (!container) return;
		const target = observeParent && container.parentElement ? container.parentElement : container;
		const wantParent =
			!observeParent && tracksInlineBounds && container.parentElement != null
				? container.parentElement
				: null;
		untrack(() => {
			if (target !== observedEl) {
				if (observedEl) unobserveResize(observedEl);
				observeResize(target, calculate);
				observedEl = target;
			}
			if (wantParent !== observedParentEl) {
				if (observedParentEl) unobserveResize(observedParentEl);
				if (wantParent != null) observeResize(wantParent, calculate);
				observedParentEl = wantParent;
			}
		});
	});

	let hasWarnedVisibleItems = false;
	$effect(() => {
		const { minVisibleItems = 0, maxVisibleItems } = options();
		if (maxVisibleItems != null && maxVisibleItems < minVisibleItems && !hasWarnedVisibleItems) {
			hasWarnedVisibleItems = true;
			devWarn(
				'useOverflow',
				`maxVisibleItems (${maxVisibleItems}) is less than ` +
					`minVisibleItems (${minVisibleItems}); the floor wins and ` +
					`minVisibleItems items will be shown.`
			);
		}
	});

	return {
		attachContainer,
		attachMeasure,
		get visibleCount() {
			return visibleCount;
		},
		get hasOverflow() {
			return visibleCount < itemCount();
		},
		get rows() {
			return config().tracksRows ? rows : 1;
		},
		get rowHeight() {
			return config().tracksRows ? rowHeight : 0;
		},
		get inlineBounds() {
			return config().tracksInlineBounds ? inlineBounds : NO_INLINE_BOUNDS;
		},
		remeasure: calculate
	};
}
