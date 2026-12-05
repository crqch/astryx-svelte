// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file gesture-counter.ts
 * @input Pointer and context-menu events through the shared input stream;
 *   keydown and click on the document
 * @output Exports the gesture identity, whether its click has run, whether a
 *   press is down, and the press claims (claimPress, claimContextMenuPress)
 * @position Internal to the package, not exported. The menu press model
 *   (hooks/use-menu-press.svelte.ts) reads the gesture to tell a click that
 *   belongs to the gesture that just pressed from a fresh one, and
 *   DropdownMenu claims the press that opened it.
 *
 * A browser light-dismiss and the trigger's own click come from ONE press, and
 * which of them the page sees first is a race. Comparing timestamps against a
 * window guesses; counting gestures does not. The counter advances on every
 * new press or keystroke, so "the click from the gesture that dismissed the
 * layer" is exactly "the click while the counter still reads what it read at
 * the dismissal", no matter how long the main thread was blocked in between.
 *
 * Ported from Astryx's `Layer/gestureCounter.ts`. Only the parts this port's
 * menu press model and DropdownMenu use are kept: the counter, the press-in-
 * flight answer, and the press claim. The layer's own `currentGestureHasClicked`
 * / `claimContextMenuPress` readers have no counterpart here yet.
 */

import { subscribeInput } from '../../utils/input-stream.js';
import { sharedState } from '../../utils/shared-realm.js';

const state = sharedState('layer/gesture-counter/state', 1, () => ({
	gesture: 0,
	clickedGesture: null as number | null,
	contextMenuGesture: null as number | null,
	pressPointerId: null as number | null,
	claimedPress: null as {
		layer: HTMLElement;
		pointerId: number;
		gesture: number;
	} | null,
	isListening: false,
	// The other documents (a frame, a pop-out window) whose presses count.
	listenedDocuments: new WeakSet<Document>(),
	unsubscribePress: null as (() => void) | null
}));

function ensureFields(): void {
	if (state.listenedDocuments === undefined) {
		state.listenedDocuments = new WeakSet();
	}
}

function advance(): void {
	state.gesture += 1;
}

// The page listens for a press's end and its context menu only while a press
// is down, so at rest it keeps no pointerup listener of its own.
function startPress(event: PointerEvent): void {
	advance();
	state.pressPointerId = event.pointerId;
	const view = event.view ?? document.defaultView;
	if (state.unsubscribePress != null || view == null) {
		return;
	}
	const unsubscribes = [
		subscribeInput(view, 'pointerup', endPress, { first: true }),
		subscribeInput(view, 'pointercancel', endPress, { first: true }),
		subscribeInput(view, 'contextmenu', markContextMenu, { first: true })
	];
	state.unsubscribePress = () => {
		for (const unsubscribe of unsubscribes) {
			unsubscribe();
		}
	};
}

function endPress(): void {
	state.pressPointerId = null;
	state.unsubscribePress?.();
	state.unsubscribePress = null;
}

function markContextMenu(): void {
	state.contextMenuGesture = state.gesture;
}

function markClicked(): void {
	state.clickedGesture = state.gesture;
}

function listen(): void {
	ensureFields();
	if (state.isListening || typeof document === 'undefined') {
		return;
	}
	state.isListening = true;
	listenIn(document);
}

function listenIn(doc: Document): void {
	// Capture phase: the count must advance before any handler reads it.
	const view = doc.defaultView;
	if (view != null) {
		subscribeInput(view, 'pointerdown', startPress, { first: true });
	}
	doc.addEventListener('keydown', advance, true);
	// Capture phase observes the click even when a consumer stops propagation.
	doc.addEventListener('click', markClicked, true);
}

/**
 * Counts the presses and keystrokes in `doc` too, from now on. A control in
 * another document (a frame, a pop-out window) calls it before its first
 * press. Calling it again, or for the page's own document, does nothing more.
 */
export function listenForGestures(doc: Document | null | undefined): void {
	listen();
	if (doc == null || doc === document || state.listenedDocuments.has(doc)) {
		return;
	}
	state.listenedDocuments.add(doc);
	listenIn(doc);
}

/**
 * Identifies the user gesture in flight. Two reads returning the same value
 * happened within one press (or one keystroke).
 */
export function currentGesture(): number {
	listen();
	return state.gesture;
}

/** Whether the click belonging to the current gesture already bubbled. */
export function currentGestureHasClicked(): boolean {
	listen();
	return state.clickedGesture === state.gesture;
}

/** Whether a press is down, its release not yet seen by the page. */
export function isPressInFlight(): boolean {
	listen();
	return state.pressPointerId !== null;
}

/**
 * Keeps the release of the press in flight from dismissing `layer`. The
 * browser's light dismiss reads a release outside every open popover as a
 * dismissal, also the release of the press that opened the popover. While the
 * pointer is outside the layer, the layer captures it, so a release there
 * lands on the layer. Over the layer the capture lets go, so hover works and a
 * release there is inside anyway. The claim ends at that press's release, or
 * when the layer closes; a later press dismisses as usual. A second claim of
 * the same press for the same layer does nothing.
 *
 * `releaseTarget` is the control the press began on, which the caller keeps
 * as the popover's invoker. It holds the pointer while the pointer is over
 * it, so its own pointerup and click still reach it. It still gets them when
 * it moves away under a pointer that stays still.
 */
export function claimPress(
	layer: HTMLElement,
	{ releaseTarget = null }: { releaseTarget?: HTMLElement | null } = {}
): void {
	listen();
	const pointerId = state.pressPointerId;
	const view = layer.ownerDocument.defaultView;
	if (pointerId === null || view == null) {
		return;
	}
	if (
		state.claimedPress !== null &&
		state.claimedPress.layer === layer &&
		state.claimedPress.pointerId === pointerId &&
		state.claimedPress.gesture === state.gesture
	) {
		return;
	}
	const claim = { layer, pointerId, gesture: state.gesture };
	state.claimedPress = claim;
	// Gives the pointer to `holder`, or lets it go when `holder` is null.
	const holdCapture = (holder: HTMLElement | null) => {
		try {
			if (holder !== null) {
				holder.setPointerCapture(pointerId);
				return;
			}
			for (const element of [layer, releaseTarget]) {
				if (element?.hasPointerCapture(pointerId) === true) {
					element.releasePointerCapture(pointerId);
				}
			}
		} catch {
			// The pointer is no longer active (its release did not reach the
			// page), so no release can dismiss the layer.
		}
	};
	// The press began on the release target, so the pointer is over it now.
	holdCapture(releaseTarget ?? layer);
	// A move of the pointer reads no layout. The claim reads the layer's box,
	// and the box of each popover open in it (a sub-menu), once. It reads them
	// again only after a scroll, a resize or a toggle in the layer.
	let boxes: DOMRect[] | null = null;
	const readBoxes = (): DOMRect[] => {
		let nested: HTMLElement[] = [];
		try {
			nested = [...layer.querySelectorAll<HTMLElement>(':popover-open')];
		} catch {
			// An engine without `:popover-open` has no nested popover to read.
		}
		return [layer, ...nested].map((el) => el.getBoundingClientRect());
	};
	const isOverLayer = (x: number, y: number): boolean => {
		boxes ??= readBoxes();
		return boxes.some((box) => x >= box.left && x < box.right && y >= box.top && y < box.bottom);
	};
	let targetBox: DOMRect | null = null;
	const isOverTarget = (x: number, y: number): boolean => {
		targetBox ??= releaseTarget?.getBoundingClientRect() ?? null;
		if (targetBox === null) {
			return false;
		}
		return x >= targetBox.left && x < targetBox.right && y >= targetBox.top && y < targetBox.bottom;
	};
	const invalidate = () => {
		boxes = null;
		targetBox = null;
	};
	const followPointer = (event: PointerEvent) => {
		if (event.pointerId === pointerId) {
			const { clientX: x, clientY: y } = event;
			if (isOverLayer(x, y)) {
				holdCapture(null);
			} else if (releaseTarget !== null && isOverTarget(x, y)) {
				holdCapture(releaseTarget);
			} else {
				holdCapture(layer);
			}
		}
	};
	const unsubscribes: (() => void)[] = [];
	const stop = () => {
		for (const unsubscribe of unsubscribes) {
			unsubscribe();
		}
		unsubscribes.length = 0;
		if (state.claimedPress === claim) {
			state.claimedPress = null;
		}
	};
	const endClaim = (event: PointerEvent) => {
		if (event.pointerId === pointerId) {
			stop();
		}
	};
	// A layer that closes while the button is still down lets the pointer go,
	// so the page under it hovers again.
	const onToggle = (event: Event) => {
		if (event.target === layer && (event as Event & { newState?: string }).newState === 'closed') {
			holdCapture(null);
			stop();
			return;
		}
		invalidate();
	};
	layer.addEventListener('toggle', onToggle, true);
	unsubscribes.push(
		subscribeInput(view, 'pointermove', followPointer),
		subscribeInput(view, 'pointerup', endClaim),
		subscribeInput(view, 'pointercancel', endClaim),
		subscribeInput(view, 'scroll', invalidate),
		subscribeInput(view, 'resize', invalidate),
		() => layer.removeEventListener('toggle', onToggle, true)
	);
}

/**
 * Claims the press in flight for `layer` (`claimPress`) when that press opened
 * a context menu (a right click).
 */
export function claimContextMenuPress(layer: HTMLElement): void {
	listen();
	if (state.contextMenuGesture === state.gesture) {
		claimPress(layer);
	}
}

/**
 * Pointer types whose *press* is a tap rather than a click.
 *
 * A pen belongs here but not in the arrival path: in detection range it hovers
 * — firing `pointerenter`/`pointermove` with no contact, exactly as a mouse
 * does, on a device where `(hover: hover)` matches — and only becomes a tap
 * once it lands. See `handlePointerEnter` in use-touch-trigger.
 */
export const TOUCH_POINTER_TYPES = new Set(['touch', 'pen']);

/** Waits for the tap that a touch or pen press may become. Internal. */
export interface TapRecognizer {
	/**
	 * Call on every press. A touch or pen press on `trigger` waits for its tap:
	 * the press's own `click`. A touch the browser takes for a scroll or a
	 * pinch (`pointercancel`) is no tap, and a new press replaces one still
	 * waiting. Returns whether the press is touch or pen.
	 */
	press(event: PointerEvent, trigger: Element | null, onTap: (tapEvent: Event) => void): boolean;
	/** Stops waiting for a press still waiting for its tap. */
	forget(): void;
	/**
	 * Whether a touch or pen press still waits for its tap, with no key press
	 * or new press since. A focus at that time is the press's own focus.
	 */
	isTouchPressCurrent(): boolean;
}

/** One tap recognizer for a trigger, released on unmount. Internal. */
export function useTapRecognizer(): TapRecognizer {
	const recognizer = createTapRecognizer();
	$effect(() => () => recognizer.forget());
	return recognizer;
}

function createTapRecognizer(): TapRecognizer {
	let stopWaiting: (() => void) | null = null;
	let waitingGesture: number | null = null;
	const forget = () => {
		stopWaiting?.();
		stopWaiting = null;
	};
	return {
		press(event, trigger, onTap) {
			forget();
			if (!TOUCH_POINTER_TYPES.has(event.pointerType)) {
				return false;
			}
			if (trigger == null) {
				return true;
			}
			// The tap must belong to this press. A key press or a new pointer press
			// advances the gesture, so a keyboard activation that later fires
			// `click` on the trigger (Enter on a button) is not mistaken for it.
			const gesture = currentGesture();
			waitingGesture = gesture;
			const stop = () => {
				trigger.removeEventListener('click', handleTap);
				trigger.removeEventListener('pointercancel', stop);
				if (stopWaiting === stop) {
					stopWaiting = null;
				}
			};
			const handleTap = (tapEvent: Event) => {
				stop();
				if (currentGesture() === gesture) {
					onTap(tapEvent);
				}
			};
			trigger.addEventListener('click', handleTap);
			trigger.addEventListener('pointercancel', stop);
			stopWaiting = stop;
			return true;
		},
		forget,
		isTouchPressCurrent: () => stopWaiting != null && waitingGesture === currentGesture()
	};
}
