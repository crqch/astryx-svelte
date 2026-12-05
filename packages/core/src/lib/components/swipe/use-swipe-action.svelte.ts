// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file use-swipe-action.svelte.ts
 * @input Per side, the panel window and its entries (Svelte attachments; the
 *   row root is the window's parent). The shared drag path (`createSnapDrag`,
 *   in `drag-to-snap-points/create-drag-to-snap-points.ts`: the trackpad
 *   splitter, the pan, the snap-point drag and the animator). The UIKit
 *   constants table (`motion/uikit/swipe-actions.ts`).
 * @output Exports `useSwipeAction` — the stops, the actions and the finger's
 *   model behind a row's swipe actions (where each part sits for the travel
 *   is `swipe-actions-layer.stylex.ts`). Also the release rules:
 *   `resolveRelease`, `confirmPoint` and `confirmedOffset`.
 * @position Internal to swipe actions, through `swipe-actions-layer.svelte`
 *   (the only module that imports it); tested through `item-swipe.svelte.test.ts`
 *   and `swipe-release.test.ts` for the release rules.
 *
 * Ported from Astryx's `Swipe/useSwipeAction.ts`.
 */

import {
	createSnapDrag,
	DEFAULT_FLICK_THRESHOLD,
	type SnapDrag,
	type SnapDragLanding,
	type SnapDragMove,
	type SnapDragRelease,
	type SnapDragTarget
} from '../../drag-to-snap-points/create-drag-to-snap-points.js';
import type { CompositorPart } from '../../drag-to-snap-points/compositor-settle.js';
import { getGestureHost } from '../../gestures/gesture-host.js';
import type { PanGestureRecognizer } from '../../gestures/pan-gesture-recognizer.js';
import { TapGestureRecognizer } from '../../gestures/tap-gesture-recognizer.js';
import { useGestureRecognizer } from '../../gestures/use-gesture-recognizer.svelte.js';
import { isRtlElement } from '../../hooks/is-rtl-element.js';
import type { MotionHandle } from '../../motion/animator.js';
import { reducedMotionFade } from '../../motion/reduced-motion.js';
import { resolveMotion } from '../../motion/resolve-motion.js';
import { resolveSnapPoint } from '../../motion/resolve-snap-point.js';
import {
	solveSpring,
	toSpring,
	type SpringCurve,
	type SpringDescription
} from '../../motion/spring.js';
import { swipeActions as SWIPE } from '../../motion/uikit/swipe-actions.js';
import { setPressHeld } from '../../private-attributes/press-held.stylex.js';
import { subscribeInput } from '../../utils/input-stream.js';
import { lockSelection } from '../../utils/selection-lock.js';

// A UIKit list row fires its outermost action only from a confirmed full swipe.
// The finger dragged past the confirm point, and is still past it when it
// lifts, at any speed. A swipe that confirmed and then backed out closes the
// row. Any other release goes by its speed first. One at `releaseVelocity` or
// faster goes the way it moves: open when opening, closed when closing. A
// slower one goes by where it is, against `openFraction` of the open width. So
// a flick opens the row even from a short drag, closes it from anywhere, and
// never fires. Travel and velocity here are logical: measured toward the side
// being uncovered, whatever the writing direction.

/** What a swipe does (`createSwipe`'s `swipeBehavior`). */
export type SwipeReleaseBehavior = 'reveal' | 'commit';

/** Where a release lands. */
export type SwipeRelease = 'closed' | 'open' | 'perform';

/**
 * Where a release lands. `travel` (px, >= 0) and `velocity` (px/s) are logical:
 * positive toward the side being uncovered. `isConfirmed`: the finger is past
 * the confirm point as it lifts. `wasConfirmed`: it was past it at some point
 * during this swipe. A confirmed release fires the outermost entry, whatever
 * its velocity. Under `commit`, nothing else fires and nothing rests. A swipe
 * that confirmed and backed out closes under either model. Otherwise, under
 * `reveal`, a release at `releaseVelocity` or faster opens the row if it is
 * opening, and closes it if it is closing. A slower one opens it past
 * `openFraction` of its open width, and closes it short of that.
 */
export function resolveRelease({
	travel,
	velocity,
	openWidth,
	isConfirmed,
	wasConfirmed,
	behavior
}: {
	travel: number;
	velocity: number;
	openWidth: number;
	isConfirmed: boolean;
	wasConfirmed: boolean;
	behavior: SwipeReleaseBehavior;
}): SwipeRelease {
	if (isConfirmed) {
		return 'perform';
	}
	if (behavior === 'commit' || wasConfirmed) {
		return 'closed';
	}
	if (velocity >= SWIPE.releaseVelocity) {
		return 'open';
	}
	if (velocity <= -SWIPE.releaseVelocity) {
		return 'closed';
	}
	return travel >= SWIPE.openFraction * openWidth ? 'open' : 'closed';
}

/**
 * The swipe at which a full swipe confirms. It is `confirmFraction` of the way
 * from the open width to the confirmation offset, and never short of the open
 * width. The confirmation offset is the row width less `confirmInset`.
 */
export function confirmPoint(openWidth: number, rowWidth: number): number {
	const confirmAt = rowWidth - SWIPE.confirmInset;
	return Math.max(openWidth, openWidth + (confirmAt - openWidth) * SWIPE.confirmFraction);
}

/** The row's offset once a full swipe has confirmed (UIKit's `confirmationThreshold`). */
export function confirmedOffset(rowWidth: number): number {
	return rowWidth - SWIPE.confirmInset;
}

// =============================================================================
// Types
// =============================================================================

export type SwipeSide = 'leading' | 'trailing';
export type SwipeBehavior = 'reveal' | 'commit';
export type SwipePhase =
	/** At rest, closed. */
	| 'idle'
	/** A drag drives the row. */
	| 'dragging'
	/** Settling where the release, a tap or a close sent it. */
	| 'settling'
	/** Resting open with the side's panel tappable (`reveal` only). */
	| 'resting'
	/** Out, after an entry with `hasRemoval` fired. */
	| 'held';

export interface SwipeState {
	phase: SwipePhase;
	/** The side whose panel is uncovered, or will be. */
	side: SwipeSide;
	/** A confirmed full swipe: letting go now fires the outermost entry. */
	isArmed: boolean;
	/**
	 * The entry that covers the side's panel, by its index on that side. From a
	 * full swipe's confirm, it is the outermost until the row is home or held
	 * out. For a tapped entry, it is that entry while its row returns or holds
	 * out.
	 */
	cover: number | null;
	/** Where the settle in progress lands (`settling` only). */
	landing?: 'idle' | 'resting' | 'held';
}

/**
 * The row is open: resting, or settling to rest open. UIKit counts a row open
 * from the release that opens it, not from when it comes to rest. An open row
 * closes on a tap on its content, a pointer outside it, a scroll or Escape.
 * Its root takes no press.
 */
export function isSwipeOpen(state: SwipeState): boolean {
	return state.phase === 'resting' || (state.phase === 'settling' && state.landing === 'resting');
}

/** The row's travel, physical px, on the root: every part reads it. */
export const SWIPE_TRAVEL_PROPERTY = '--_item-swipe-travel';
/** How far a full swipe has confirmed, 0 to 1, on the root. */
export const SWIPE_CONFIRM_PROPERTY = '--_item-swipe-confirm';

/**
 * A side's geometry, written on its window when a drag begins. The pin
 * (physical px) is where the entries sit against the track, so they stay at the
 * outer edge. The side's physical sign is +1 on the left. Then its open width
 * (px), and the outermost entry's slide on a confirmed full swipe (physical
 * px). The entries' and the outermost entry's transforms read them.
 */
export const SWIPE_PIN_PROPERTY = '--_item-swipe-pin';
export const SWIPE_SIGN_PROPERTY = '--_item-swipe-sign';
export const SWIPE_OPEN_PROPERTY = '--_item-swipe-open';
export const SWIPE_SLIDE_PROPERTY = '--_item-swipe-slide';

/** Svelte attachments for the elements of one side's panel the gesture reads. */
export interface SwipePanelRefs {
	/** The window over the row's resting box; the side's pin is written on it. */
	panel: (element: HTMLElement) => () => void;
	/**
	 * Each entry other than the outermost: the attachment for the entry with
	 * `key`, stable per key. Their natural widths together, the outermost
	 * entry's included, are how far the row opens.
	 */
	entry: (key: string) => (element: HTMLElement) => () => void;
	/** The outermost entry, which slides to the row's edge on a full swipe. */
	outer: (element: HTMLElement) => () => void;
}

export interface UseSwipeActionOptions {
	behavior: () => SwipeBehavior;
	/**
	 * How many entries each side has. A drag toward a side without any never
	 * begins. A side with two or more confirms a full swipe only from the row
	 * open on that side.
	 */
	sides: () => { leading: number; trailing: number };
	/**
	 * Fire the side's outermost entry. Returns whether the row holds out
	 * afterwards (the entry's `hasRemoval`).
	 */
	fireOutermost: (side: SwipeSide) => boolean;
	/** Whether the side's outermost entry can fire: a disabled one never confirms a full swipe. */
	canConfirm: (side: SwipeSide) => boolean;
}

export interface UseSwipeActionResult {
	readonly state: SwipeState;
	/** Attach each side's moving panel parts. */
	panelRefs: Record<SwipeSide, SwipePanelRefs>;
	/**
	 * A resting panel's entry was tapped. Without `hasRemoval` (`holdsOut`), it
	 * fires at once and the row closes. With it, the row slides out, the entry
	 * fires once the row's content has left its box, and the row holds out. The
	 * tapped entry, at index `cover` on its side, covers the panel meanwhile.
	 */
	activateEntry: (fire: () => void, holdsOut: boolean, cover: number) => void;
	/** Close an open row. */
	close: () => void;
	/** Escape closes an open row with focus inside it. */
	onKeyDown: (event: KeyboardEvent) => void;
	/** The row root the gesture attaches to, once the panels have mounted. */
	rootRef: { readonly current: HTMLElement | null };
}

// =============================================================================
// Geometry (pure)
// =============================================================================

export interface SwipeLayout {
	side: SwipeSide;
	/** +1 when the inline end is to the right (LTR), -1 under RTL. */
	inlineSign: 1 | -1;
	/** The side's entries at their natural widths together: how far the row opens. */
	openWidth: number;
	/** The outermost entry's width. */
	outerWidth: number;
	/** The row's width. */
	rowWidth: number;
}

/** The side a drag from a closed row uncovers: toward the inline end is leading. */
function sideFor(dx: number, inlineSign: 1 | -1): SwipeSide {
	return dx * inlineSign > 0 ? 'leading' : 'trailing';
}

/** +1 when the side's panel is on the physical left, -1 on the right. */
export function physicalSign(side: SwipeSide, inlineSign: 1 | -1): 1 | -1 {
	return side === 'leading' ? inlineSign : inlineSign === 1 ? -1 : 1;
}

/**
 * The finger's travel from touch-down at which its swipe begins: the row's
 * claim on the touch. From there the row is at the finger's travel.
 */
const FINGER_SWIPE_START = SWIPE.claim;

/** How close to its target a lead in flight counts as grown, in px. */
const LEAD_REST = 0.25;

/** A finger's lead at `now` (performance.now() ms): grown, or in flight. */
function leadNow(drag: Drag, now: number): number {
	const motion = drag.leadMotion;
	if (motion == null) {
		return drag.lead;
	}
	const t = (now - motion.start) / 1000;
	return t < motion.curve.settleTime(LEAD_REST) ? motion.curve.value(t) : drag.lead;
}

/** How fast a finger's lead moves at `now`, in px/s. */
function leadVelocity(drag: Drag, now: number): number {
	const motion = drag.leadMotion;
	return motion == null ? 0 : motion.curve.velocity((now - motion.start) / 1000);
}

/** How far out a row goes when an entry fires and the row leaves (logical px). */
function outTravel(layout: SwipeLayout): number {
	return layout.rowWidth + SWIPE.slideOutOvershoot;
}

/**
 * A side's stops, physical px along x, ascending: rest, the open width, and
 * out past the row's edge (a full swipe). Item declares these and nothing
 * of the drag's own motion.
 */
function stopsOf(layout: SwipeLayout): number[] {
	const sign = physicalSign(layout.side, layout.inlineSign);
	return [0, sign * layout.openWidth, sign * outTravel(layout)].sort((a, b) => a - b);
}

/** Which stop: rest, open, or out. */
type Stop = 'rest' | 'open' | 'out';

function stopIndex(layout: SwipeLayout, stop: Stop): number {
	const sign = physicalSign(layout.side, layout.inlineSign);
	const value =
		stop === 'rest' ? 0 : stop === 'open' ? sign * layout.openWidth : sign * outTravel(layout);
	return stopsOf(layout).indexOf(value);
}

function stopAt(layout: SwipeLayout, index: number): Stop {
	const value = stopsOf(layout)[index] ?? 0;
	return value === 0 ? 'rest' : Math.abs(value) === layout.openWidth ? 'open' : 'out';
}

/**
 * What started a settle: a touch drag ending (its release, or the browser
 * taking the touch), or anything else. Anything else is Escape, a pointer
 * outside, a tapped entry, a tap on the content, a scroll, or a pen's or a
 * trackpad's release.
 */
type SettleCause = 'release' | 'other';

// =============================================================================
// The hook
// =============================================================================

const IDLE_STATE: SwipeState = {
	cover: null,
	isArmed: false,
	phase: 'idle',
	side: 'leading'
};

/** Below this the row is at rest, closed. */
const AT_REST_PX = 0.5;

/**
 * A side's panel as the gesture reads it: the window it writes the side's pin
 * on, and the entries. Their natural widths together open the row.
 */
interface SidePanel {
	window: HTMLElement | null;
	/** The entries other than the outermost, by key. */
	entries: Map<string, HTMLElement>;
	/** The attachment for the entry with `key`, stable per key. */
	entryRef: (key: string) => (element: HTMLElement) => () => void;
	outer: HTMLElement | null;
}

function createSidePanel(): SidePanel {
	const entries = new Map<string, HTMLElement>();
	const refs = new Map<string, (element: HTMLElement) => () => void>();
	return {
		entries,
		entryRef: (key) => {
			let attach = refs.get(key);
			if (attach == null) {
				attach = (element: HTMLElement) => {
					entries.set(key, element);
					return () => {
						if (entries.get(key) === element) {
							entries.delete(key);
						}
					};
				};
				refs.set(key, attach);
			}
			return attach;
		},
		outer: null,
		window: null
	};
}

/** The entries' natural widths together, the outermost's included: how far the row opens. */
function openWidthOf(side: SidePanel): number {
	let width = side.outer?.offsetWidth ?? 0;
	for (const entry of side.entries.values()) {
		width += entry.offsetWidth;
	}
	return width;
}

interface Drag {
	layout: SwipeLayout;
	/** The swipe at which the full swipe confirms. */
	confirmAt: number;
	/**
	 * The full swipe can confirm: the side's outermost entry can fire, and a
	 * side with two or more entries was open when the drag began.
	 */
	canConfirm: boolean;
	/** A trackpad's scroll drives it, not a finger or a pen. */
	isScroll: boolean;
	/** The swipe began: the row follows. */
	started: boolean;
	/** Which way the swipe began: +1 toward the side, -1 away. */
	startSign: number;
	/** The travel the row had when the swipe began (logical, >= 0). */
	baseTravel: number;
	/**
	 * The swipe's travel toward the side on UIKit's measure, counted from its
	 * dead zone for a finger (logical, >= 0: never past rest). The full swipe
	 * confirms on it.
	 */
	raw: number;
	/**
	 * Where the row is drawn toward the side, less any lead (logical, >= 0). A
	 * finger's row is at the finger's travel since touch-down.
	 */
	held: number;
	/**
	 * How far a confirmed finger's row runs ahead of the finger once its lead
	 * has grown (logical); 0 when not confirmed.
	 */
	lead: number;
	/** The lead's growth or shrink in flight, and when it began (ms). */
	leadMotion: { curve: SpringCurve; start: number } | null;
	/** Confirmed: the swipe is past the confirm point. */
	isArmed: boolean;
	/** The full swipe confirmed at some point in this swipe. */
	wasConfirmed: boolean;
	/**
	 * Under Reduce Motion, when the cross-fade a confirm or a back-out started
	 * ends (performance.now() ms): until then the moves leave it alone.
	 */
	dipUntil?: number;
}

/**
 * Subscribes the closes of an open row. A pointer landing anywhere outside it
 * closes it, which is also how a drag on a neighbour closes it. So one row rests
 * open at a time, with no shared state. A scroll of anything that moves it (the
 * list, the page) closes it too, as a UIKit row closes when its table scrolls.
 * A scroll that starts on the row itself lands no pointer outside it. Returns
 * the unsubscribe.
 */
function subscribeOpenRowCloses(
	root: HTMLElement,
	openSide: () => SwipeSide | undefined,
	close: (start?: 'next-frame') => void
): () => void {
	const view = root.ownerDocument.defaultView;
	if (view == null) {
		return () => {};
	}
	const onOutside = (event: PointerEvent) => {
		if (event.target instanceof Node && !root.contains(event.target)) {
			close('next-frame');
		}
	};
	const onScroll = (event: Event) => {
		const { target } = event;
		if (!(target === view.document || (target instanceof Element && target.contains(root)))) {
			return;
		}
		// Focus inside the open panel means the scroll may be the browser
		// bringing the focused entry into view (keyboard or VoiceOver): the row
		// stays. Focus anywhere else, the row's own content included, closes it.
		const side = openSide();
		const panel = side == null ? null : root.querySelector(`[data-swipe-panel="${side}"]`);
		if (panel?.contains(view.document.activeElement) !== true) {
			close();
		}
	};
	const stops = [
		subscribeInput(view, 'pointerdown', onOutside),
		subscribeInput(view, 'scroll', onScroll)
	];
	return () => {
		for (const stop of stops) {
			stop();
		}
	};
}

/**
 * The first focusable thing in the row outside its swipe panels, for focus to
 * land on when a resting panel closes under it.
 */
function focusRowContent(root: HTMLElement): void {
	const candidates = root.querySelectorAll<HTMLElement>(
		'button, a[href], input, [tabindex]:not([tabindex="-1"])'
	);
	for (const el of candidates) {
		if (el.closest('[data-swipe-panel]') == null) {
			el.focus();
			return;
		}
	}
	// The row's own document and realm, so a row in another frame works too.
	const active = root.ownerDocument.activeElement;
	const view = root.ownerDocument.defaultView;
	if (view != null && active instanceof view.HTMLElement) {
		active.blur();
	}
}

/**
 * A row's swipe runs the shared drag path every followed pan runs: the
 * splitter, the pan, the snap-point drag and the animator. The row declares its
 * stops per side: rest, the open width, and out past the row's edge for a full
 * swipe. It also declares its actions. The drag draws the row's travel into one
 * custom property on the root, which every part of the panel reads
 * (`swipe-actions-layer.svelte`). A settle writes its end there at once, and
 * each part plays the way there on the compositor, all on one clock.
 */
export function useSwipeAction({
	behavior,
	sides,
	fireOutermost,
	canConfirm
}: UseSwipeActionOptions): UseSwipeActionResult {
	let state = $state<SwipeState>(IDLE_STATE);
	// The state the pan callbacks and the input listeners read outside Svelte
	// tracking. `setSwipeState`, the one way the state changes, writes it.
	let stateRef: SwipeState = IDLE_STATE;
	/** The layout of the side that moved last: where the row is, and how to move it. */
	let layoutRef: SwipeLayout | null = null;
	let stopCloses: (() => void) | null = null;

	const panels: Record<SwipeSide, SidePanel> = {
		leading: createSidePanel(),
		trailing: createSidePanel()
	};
	let drag: Drag | null = null;
	/**
	 * The side whose outermost entry the last press landed on, with the row open
	 * on it.
	 */
	let landedOn: SwipeSide | null = null;
	/** The shared drag on the root. */
	let snap: SnapDrag | null = null;
	/** The frame that draws a finger's lead in flight. */
	let leadFrame: number | null = null;

	let rootEl = $state<HTMLElement | null>(null);
	const rootRef = {
		get current(): HTMLElement | null {
			return rootEl;
		}
	};

	const isOpen = (): boolean => isSwipeOpen(stateRef);

	// Every transition goes through here. So the one that opens or closes the row
	// holds or frees its root's press at once, from the handler that caused it.
	// An open row's root takes no press, so a tap on its content only closes it.
	const setSwipeState = (next: SwipeState): void => {
		const wasOpen = isSwipeOpen(stateRef);
		const isOpenNow = isSwipeOpen(next);
		stateRef = next;
		state = next;
		if (wasOpen !== isOpenNow) {
			const root = rootEl;
			stopCloses?.();
			stopCloses = null;
			if (root != null) {
				setPressHeld(root, isOpenNow);
				if (isOpenNow) {
					stopCloses = subscribeOpenRowCloses(
						root,
						() => layoutRef?.side,
						(start) => close(start)
					);
				}
			}
		}
	};

	const refsFor = (side: SidePanel): SwipePanelRefs => ({
		entry: (key) => side.entryRef(key),
		outer: (element: HTMLElement) => {
			side.outer = element;
			return () => {
				if (side.outer === element) {
					side.outer = null;
				}
			};
		},
		panel: (element: HTMLElement) => {
			if (element.parentElement != null) {
				rootEl = element.parentElement;
			}
			side.window = element;
			return () => {
				if (side.window === element) {
					side.window = null;
				}
				if (panels.leading.window == null && panels.trailing.window == null) {
					rootEl = null;
				}
			};
		}
	});

	const panelRefs: Record<SwipeSide, SwipePanelRefs> = {
		leading: refsFor(panels.leading),
		trailing: refsFor(panels.trailing)
	};

	/** The row's travel on screen now, physical px. */
	const presentedX = (): number => snap?.position() ?? 0;

	/** The row's travel on screen now, logical, on `layout`'s side. */
	const travelNow = (layout: SwipeLayout): number =>
		Math.max(0, presentedX() * physicalSign(layout.side, layout.inlineSign));

	/**
	 * The full swipe's confirm for a travel (physical px). It is 0 short of the
	 * confirm point, 1 at UIKit's confirmation offset, and in step with the row
	 * between them.
	 */
	const confirmOf = (x: number): number => {
		const layout = layoutRef;
		const currentState = stateRef;
		// Only the outermost entry's cover moves it. A drag that cannot confirm
		// leaves every entry where it is.
		if (
			layout == null ||
			currentState.side !== layout.side ||
			currentState.cover !== sides()[layout.side] - 1 ||
			!canConfirm(layout.side)
		) {
			return 0;
		}
		const travel = x * physicalSign(layout.side, layout.inlineSign);
		const from = confirmPoint(layout.openWidth, layout.rowWidth);
		const to = confirmedOffset(layout.rowWidth);
		if (to <= from) {
			return travel >= to ? 1 : 0;
		}
		return Math.min(1, Math.max(0, (travel - from) / (to - from)));
	};

	/** The settle spring of what drives the row: UIKit's for a finger's model. */
	const settleSpringFor = (isScroll: boolean): SpringDescription | undefined =>
		isScroll ? undefined : SWIPE.settle;

	/** The shared drag settled on a stop: the row lands there. */
	const landed = (index: number): void => {
		const layout = layoutRef;
		if (layout == null) {
			return;
		}
		const stop = stopAt(layout, index);
		if (stop === 'out') {
			// Out after a fire: holding (`hasRemoval`), unless the fire already
			// started the spring back.
			if (stateRef.phase === 'settling') {
				setSwipeState({
					cover: stateRef.cover,
					isArmed: false,
					phase: 'held',
					side: layout.side
				});
			}
			return;
		}
		setSwipeState(
			stop === 'rest'
				? IDLE_STATE
				: { cover: null, isArmed: false, phase: 'resting', side: layout.side }
		);
	};

	/** The moving parts of the row, each with its own offset at a travel. */
	const settleParts = (root: HTMLElement): CompositorPart[] => {
		const parts: CompositorPart[] = [{ element: root, offset: (travel) => travel }];
		for (const side of ['leading', 'trailing'] as const) {
			const panel = panels[side].window;
			const track = panel?.firstElementChild;
			if (panel == null || !(track instanceof HTMLElement)) {
				continue;
			}
			// The side's geometry, with the fallbacks its CSS reads.
			const read = (name: string, fallback: number) => {
				const value = Number.parseFloat(panel.style.getPropertyValue(name));
				return Number.isNaN(value) ? fallback : value;
			};
			const pin = read(SWIPE_PIN_PROPERTY, 0);
			const sign = read(SWIPE_SIGN_PROPERTY, 1);
			const open = read(SWIPE_OPEN_PROPERTY, 0);
			const slide = read(SWIPE_SLIDE_PROPERTY, 0);
			const entryX = (travel: number) => pin - sign * Math.min(sign * travel, open);
			const layout = layoutRef;
			const confirmBends =
				layout == null || layout.side !== side
					? []
					: [
							sign * confirmPoint(layout.openWidth, layout.rowWidth),
							sign * confirmedOffset(layout.rowWidth)
						];
			parts.push(
				{ element: panel, offset: (travel) => -travel },
				{ element: track, offset: (travel) => travel }
			);
			const entries = Array.from(track.children).filter(
				(child): child is HTMLElement => child instanceof HTMLElement
			);
			entries.forEach((entry, index) => {
				const isOuter = index === entries.length - 1;
				parts.push({
					element: entry,
					offset: isOuter ? (travel) => entryX(travel) + slide * confirmOf(travel) : entryX,
					bends: isOuter ? [sign * open, ...confirmBends] : [sign * open]
				});
			});
		}
		return parts;
	};

	/**
	 * Settle the row on a stop and land in `phase`. The shared drag reports the
	 * landing (`onSettle`) unless something interrupts it.
	 */
	const settle = (
		layout: SwipeLayout,
		stop: Stop,
		phase: 'idle' | 'resting' | 'held',
		options: {
			cause?: SettleCause;
			velocity?: number;
			spring?: SpringDescription;
			onPass?: { offset: number; direction: 1 | -1; call: () => void };
			start?: 'next-frame';
			cover?: number | null;
		} = {}
	): MotionHandle | null => {
		if (snap == null) {
			return null;
		}
		layoutRef = layout;
		setSwipeState({
			cover: options.cover ?? null,
			isArmed: false,
			landing: phase,
			phase: 'settling',
			side: layout.side
		});
		const touchRelease = options.cause === 'release';
		// UIKit's settle spring unless the settle names one; a trackpad's names
		// none on purpose: the shared drag's own settle spring.
		const spring = 'spring' in options ? options.spring : SWIPE.settle;
		snap.setSnapPoints(stopsOf(layout));
		const index = stopIndex(layout, stop);
		return snap.settleTo(index, {
			spring,
			touchRelease,
			...(options.velocity != null ? { velocity: options.velocity } : {}),
			...(options.onPass != null ? { onPass: options.onPass } : {}),
			...(options.start != null ? { start: options.start } : {})
		});
	};

	/** Slide the row out toward the edge it travelled toward, and fire once its content has left its box. */
	const slideOutThenFire = (
		layout: SwipeLayout,
		fire: () => boolean,
		options: {
			cause: SettleCause;
			velocity?: number;
			spring?: SpringDescription;
			start?: 'next-frame';
			cover: number;
		}
	): void => {
		const sign = physicalSign(layout.side, layout.inlineSign);
		settle(layout, 'out', 'held', {
			...options,
			onPass: {
				offset: sign * layout.rowWidth,
				direction: sign,
				call: () => {
					if (fire()) {
						snap?.finishSettle();
					}
				}
			}
		});
	};

	/** A confirmed full swipe: out with the outermost entry covering the row's place. */
	const slideOutAndFire = (
		layout: SwipeLayout,
		cause: SettleCause,
		motion: { velocity?: number; spring?: SpringDescription } = {}
	): void => {
		const cover = sides()[layout.side] - 1;
		slideOutThenFire(
			layout,
			() => {
				if (fireOutermost(layout.side)) {
					return true;
				}
				settle(layout, 'rest', 'idle', { cause, ...motion, cover });
				return false;
			},
			{ cause, ...motion, cover }
		);
	};

	/** Closes an open row. */
	const close = (start?: 'next-frame'): void => {
		const layout = layoutRef;
		if (!isOpen() || layout == null) {
			return;
		}
		const root = rootEl;
		if (root != null && root.contains(root.ownerDocument.activeElement)) {
			focusRowContent(root);
		}
		settle(layout, 'rest', 'idle', start != null ? { start } : {});
	};

	const activateEntry = (fire: () => void, holdsOut: boolean, cover: number): void => {
		const layout = layoutRef;
		if (!isSwipeOpen(stateRef) || layout == null) {
			return;
		}
		const root = rootEl;
		if (root != null && root.contains(root.ownerDocument.activeElement)) {
			focusRowContent(root);
		}
		if (holdsOut) {
			const fireAndHold = () => {
				fire();
				return true;
			};
			slideOutThenFire(layout, fireAndHold, {
				cause: 'other',
				start: 'next-frame',
				cover
			});
			return;
		}
		fire();
		settle(layout, 'rest', 'idle', { start: 'next-frame', cover });
	};

	// ---------------------------------------------------------------------------
	// The drag's model: where a drag draws the row, and where a release lands.

	const stopLeadFrames = (): void => {
		if (leadFrame != null) {
			cancelAnimationFrame(leadFrame);
			leadFrame = null;
		}
	};

	const drawLeadFrame = (): void => {
		leadFrame = null;
		if (drag?.leadMotion == null || snap == null) {
			return;
		}
		const { layout, leadMotion } = drag;
		const now = performance.now();
		const sign = physicalSign(layout.side, layout.inlineSign);
		snap.animator.set({ x: sign * (drag.held + leadNow(drag, now)) });
		if ((now - leadMotion.start) / 1000 < leadMotion.curve.settleTime(LEAD_REST)) {
			leadFrame = requestAnimationFrame(drawLeadFrame);
		} else {
			drag.leadMotion = null;
		}
	};

	const begin = (move: SnapDragMove): boolean => {
		const root = rootEl;
		if (root == null) {
			return false;
		}
		const inlineSign: 1 | -1 = isRtlElement(root) ? -1 : 1;
		const side: SwipeSide =
			Math.abs(move.start) > AT_REST_PX
				? move.start * inlineSign > 0
					? 'leading'
					: 'trailing'
				: sideFor(move.total, inlineSign);
		const layout: SwipeLayout = {
			inlineSign,
			openWidth: openWidthOf(panels[side]),
			outerWidth: panels[side].outer?.offsetWidth ?? 0,
			rowWidth: root.clientWidth,
			side
		};
		const sign = physicalSign(side, inlineSign);
		const panel = panels[side].window;
		panel?.style.setProperty(SWIPE_PIN_PROPERTY, `${sign * layout.openWidth}px`);
		panel?.style.setProperty(SWIPE_SIGN_PROPERTY, String(sign));
		panel?.style.setProperty(SWIPE_OPEN_PROPERTY, `${layout.openWidth}px`);
		panel?.style.setProperty(
			SWIPE_SLIDE_PROPERTY,
			`${sign * (layout.openWidth - layout.outerWidth)}px`
		);
		layoutRef = layout;
		snap?.setSnapPoints(stopsOf(layout));
		const current = stateRef;
		const sideCount = sides()[side];
		const isDeliberate =
			(move.input !== 'scroll' && landedOn === side) ||
			(current.side === side && (isSwipeOpen(current) || current.cover === sideCount - 1));
		drag = {
			baseTravel: 0,
			canConfirm: canConfirm(side) && (sideCount < 2 || isDeliberate),
			confirmAt: confirmPoint(layout.openWidth, layout.rowWidth),
			isArmed: false,
			isScroll: move.input === 'scroll',
			raw: 0,
			held: 0,
			lead: 0,
			leadMotion: null,
			started: false,
			startSign: 1,
			wasConfirmed: false,
			layout
		};
		return true;
	};

	const track = (move: SnapDragMove): SnapDragTarget | null => {
		if (drag == null) {
			return null;
		}
		const { layout } = drag;
		const sign = physicalSign(layout.side, layout.inlineSign);
		if (!drag.started) {
			if (!drag.isScroll && Math.abs(move.total) < FINGER_SWIPE_START) {
				return null;
			}
			drag.started = true;
			drag.startSign = Math.sign(move.total * sign) || 1;
			drag.baseTravel = travelNow(layout);
			setSwipeState({
				cover: drag.isArmed ? sides()[layout.side] - 1 : null,
				isArmed: drag.isArmed,
				phase: 'dragging',
				side: layout.side
			});
		}
		const swipe = drag.isScroll
			? move.translation * sign
			: move.total * sign - drag.startSign * SWIPE.hysteresis;
		const raw = Math.max(0, drag.baseTravel + swipe);
		drag.raw = raw;
		const held = drag.isScroll ? raw : Math.max(0, drag.baseTravel + move.total * sign);
		drag.held = held;
		const isArmed = drag.canConfirm && raw >= drag.confirmAt;
		const flipped = isArmed !== drag.isArmed;
		const fade = reducedMotionFade(rootEl);
		const now = performance.now();
		if (flipped) {
			const from = leadNow(drag, now);
			const velocity = leadVelocity(drag, now);
			drag.lead = isArmed ? Math.max(0, confirmedOffset(layout.rowWidth) - held) : 0;
			drag.leadMotion =
				drag.isScroll || fade != null
					? null
					: {
							curve: solveSpring(toSpring(resolveMotion(rootEl, SWIPE.tracking)), {
								from,
								to: drag.lead,
								velocity
							}),
							start: now
						};
			if (drag.leadMotion != null && leadFrame == null) {
				leadFrame = requestAnimationFrame(drawLeadFrame);
			}
			drag.isArmed = isArmed;
			drag.wasConfirmed ||= isArmed;
			setSwipeState({
				cover: isArmed ? sides()[layout.side] - 1 : null,
				isArmed,
				phase: 'dragging',
				side: layout.side
			});
		}
		const travel = drag.isScroll
			? isArmed
				? Math.max(raw, confirmedOffset(layout.rowWidth))
				: raw
			: held + leadNow(drag, now);
		const offset = sign * travel;
		if (fade == null) {
			return drag.isScroll && flipped ? { offset, spring: SWIPE.tracking } : { offset };
		}
		if (flipped) {
			drag.dipUntil = now + fade.duration;
			return { offset, spring: SWIPE.tracking };
		}
		if (drag.dipUntil != null && now < drag.dipUntil) {
			return null;
		}
		drag.dipUntil = undefined;
		return { offset };
	};

	const release = (end: SnapDragRelease): SnapDragLanding | null => {
		const currentDrag = drag;
		drag = null;
		stopLeadFrames();
		if (currentDrag == null || !currentDrag.started) {
			return null;
		}
		const { layout } = currentDrag;
		const sign = physicalSign(layout.side, layout.inlineSign);
		const velocity = end.velocity * sign;
		const cause: SettleCause = end.input === 'touch' ? 'release' : 'other';
		const currentBehavior = behavior();
		let landing: 'closed' | 'open' | 'perform';
		if (currentDrag.isScroll) {
			if (currentDrag.isArmed) {
				landing = 'perform';
			} else {
				const { index } = resolveSnapPoint({
					points: currentBehavior === 'commit' ? [0] : [0, layout.openWidth],
					position: currentDrag.raw,
					velocity,
					flickThreshold: DEFAULT_FLICK_THRESHOLD,
					start: currentDrag.baseTravel
				});
				landing = index === 1 ? 'open' : 'closed';
			}
		} else {
			landing = resolveRelease({
				behavior: currentBehavior,
				isConfirmed: currentDrag.isArmed,
				openWidth: layout.openWidth,
				travel: currentDrag.held,
				velocity,
				wasConfirmed: currentDrag.wasConfirmed
			});
		}
		const motion = {
			velocity: end.velocity,
			spring: settleSpringFor(currentDrag.isScroll)
		};
		if (landing === 'perform') {
			slideOutAndFire(layout, cause, motion);
		} else if (landing === 'open') {
			settle(layout, 'open', 'resting', { cause, ...motion });
		} else {
			settle(layout, 'rest', 'idle', { cause, ...motion });
		}
		return null;
	};

	const cancel = (): SnapDragLanding | null => {
		const currentDrag = drag;
		drag = null;
		stopLeadFrames();
		if (currentDrag != null && currentDrag.started) {
			settle(currentDrag.layout, 'rest', 'idle', {
				cause: 'release',
				spring: settleSpringFor(currentDrag.isScroll)
			});
		}
		return null;
	};

	// The shared drag on the root, created once the root is known.
	$effect(() => {
		const root = rootEl;
		if (root == null) {
			return;
		}
		const instance = createSnapDrag(root, {
			axis: 'x',
			snapPoints: [0],
			customProperty: {
				name: SWIPE_TRAVEL_PROPERTY,
				syntax: '<length>',
				companion: {
					name: SWIPE_CONFIRM_PROPERTY,
					syntax: '<number>',
					map: (x: number) => confirmOf(x)
				}
			},
			compositorParts: () => settleParts(root),
			onSettle: landed,
			pan: {
				allowedPointerTypes: ['touch', 'pen'],
				allowedScrollTypes: ['continuous'],
				hysteresis: SWIPE.claim,
				maximumNumberOfTouches: 1,
				name: 'Item.swipe',
				selectionLock: lockSelection,
				shouldReceiveTouch: (_pan, touch) => {
					const current = stateRef;
					const { target } = touch;
					landedOn =
						touch.scrollType == null &&
						isSwipeOpen(current) &&
						target instanceof Node &&
						panels[current.side].outer?.contains(target) === true
							? current.side
							: null;
					return true;
				},
				shouldBegin: (pan: PanGestureRecognizer) => {
					if (getGestureHost(root.ownerDocument).fingersDown() > 1) {
						return false;
					}
					if (stateRef.phase === 'held') {
						return false;
					}
					const inlineSign: 1 | -1 = isRtlElement(root) ? -1 : 1;
					return (
						Math.abs(presentedX()) > AT_REST_PX ||
						sides()[sideFor(pan.totalTranslation().x, inlineSign)] > 0
					);
				}
			},
			model: {
				begin: (move) => begin(move),
				move: (move) => track(move),
				release: (end) => release(end),
				cancel: () => cancel()
			}
		});
		snap = instance;
		return () => {
			snap = null;
			instance.destroy();
			// The root outlives the swipe: it gets its own styles and press back.
			root.style.removeProperty(SWIPE_TRAVEL_PROPERTY);
			root.style.removeProperty(SWIPE_CONFIRM_PROPERTY);
			stopCloses?.();
			stopCloses = null;
			stopLeadFrames();
			setPressHeld(root, false);
		};
	});

	// A touch tap on an open row's own content closes it and activates nothing.
	useGestureRecognizer(
		() => rootEl,
		() =>
			new TapGestureRecognizer({
				name: 'item-swipe-dismiss',
				allowedPointerTypes: ['touch'],
				shouldReceiveTouch: (_tap, touch) =>
					isOpen() &&
					!(touch.target instanceof Element && touch.target.closest('[data-swipe-panel]') != null)
			}),
		(tap) => {
			if (tap.state === 'ended') {
				close('next-frame');
			}
		}
	);

	const onKeyDown = (event: KeyboardEvent): void => {
		if (event.key === 'Escape' && isOpen()) {
			event.stopPropagation();
			close('next-frame');
		}
	};

	return {
		get state() {
			return state;
		},
		panelRefs,
		activateEntry,
		close,
		onKeyDown,
		rootRef
	};
}
