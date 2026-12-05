// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file keyboard-height.ts
 * @input The visual viewport, the window's input stream (focus, blur,
 *   resize, scroll and touch), and the layout viewport's height
 * @output The on-screen keyboard module: measureKeyboardHeight,
 *   isKeyboardMeasurable, hasVirtualKeyboard, subscribeKeyboardHeight,
 *   getKeyboardHeight, isTextEntryControl, findTextEntryControl,
 *   refuseFocusReveal, watchRevealPan, panVisualViewportTo and
 *   NON_TEXT_INPUT_TYPES
 * @position Core's one source for the on-screen keyboard. It is internal to
 *   core and never exported from the package.
 */

import { armClickGuard } from '../utils/click-guard.js';
import { matchesMediaQuery } from '../utils/coarse-pointer.js';
import { getTouches, subscribeInput } from '../utils/input-stream.js';
import { isElement, isHTMLElement, isNode } from '../utils/node-type.js';
import { layoutViewportHeight } from '../utils/layout-viewport.js';
import { PRESS_SLOP_PX } from '../utils/press-gesture.js';
import { caretAt } from '../utils/selection-lock.js';
import { sharedWeakMap } from '../utils/shared-realm.js';

// A shortfall smaller than this is rounding, not a keyboard.
export const KEYBOARD_EPSILON = 1;
// Android's Remove animations setting, which makes Chrome report a hide in
// steps.
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
// How long a step of a hide waits for the next report. It is longer than
// Gboard's whole hide (hideMs).
const HIDE_STEP_WAIT_MS = 300;
// How long a hide's steps wait in all, from the first. A toolbar's moves
// while a lower keyboard stays up cannot hold the layout longer.
const HIDE_STEP_LIMIT_MS = 1000;
export const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
	'button',
	'checkbox',
	'color',
	'file',
	'hidden',
	'image',
	'radio',
	'range',
	'reset',
	'submit'
]);

/**
 * Whether this window measures the keyboard: a top-level document with a
 * visual viewport.
 */
export function isKeyboardMeasurable(win: Window): boolean {
	return win.visualViewport != null && win.self === win.top;
}

/**
 * The on-screen keyboard's height over the layout viewport, CSS px. It is 0
 * when none is shown, also while pinch-zoomed, and wherever
 * `isKeyboardMeasurable` is false.
 */
export function measureKeyboardHeight(win: Window): number {
	const viewport = win.visualViewport;
	if (viewport == null || !isKeyboardMeasurable(win)) {
		return 0;
	}
	const height = layoutViewportHeight(win) - viewport.height * (viewport.scale ?? 1);
	return height > KEYBOARD_EPSILON ? Math.round(height * 100) / 100 : 0;
}

/** A report from the keyboard module, in the order the window raised them. */
export type KeyboardHeightEvent =
	| {
			/** The visual viewport or the window changed size or position. */
			type: 'viewport';
			/** The keyboard height after this report. */
			height: number;
			/** The report's event time (the document timeline). */
			timeStamp: number;
	  }
	| {
			/** Focus moved into (`focusin`) or out of (`focusout`) `target`. */
			type: 'focusin' | 'focusout';
			height: number;
			timeStamp: number;
			target: EventTarget | null;
			relatedTarget: EventTarget | null;
	  };

interface KeyboardStore {
	height: number;
	/** The input stream's touch starts at the last hide, or null before one. */
	startsAtHide: number | null;
	listeners: Set<(event: KeyboardHeightEvent) => void>;
	/** The subscribers that asked for focus moves too (the layout guide). */
	focusListeners: Set<(event: KeyboardHeightEvent) => void>;
	detach: (() => void) | null;
	detachFocus: (() => void) | null;
}

// The store holds the hide's touch count. A copy of Core with another store
// shape keeps its own store under another version.
const stores = sharedWeakMap<Window, KeyboardStore>('keyboard/keyboard-height/stores', 2);

function storeOf(win: Window): KeyboardStore {
	let store = stores.get(win);
	if (store == null) {
		store = {
			height: 0,
			startsAtHide: null,
			listeners: new Set(),
			focusListeners: new Set(),
			detach: null,
			detachFocus: null
		};
		stores.set(win, store);
	}
	return store;
}

/**
 * Whether `win` has the VirtualKeyboard API, as Chrome on Android does. The
 * keyboard layout guide reads Chrome's profile there (keyboardProfileOf).
 */
export function hasVirtualKeyboard(win: Window): boolean {
	return 'virtualKeyboard' in win.navigator;
}

// Whether a report of `height` is one step of a hide. Under Remove
// animations, Chrome on Android reports a hide as several lower keyboards
// that are still up, before the report of none.
function isHideStep(win: Window, shown: number, height: number): boolean {
	return (
		height > KEYBOARD_EPSILON &&
		height < shown - KEYBOARD_EPSILON &&
		hasVirtualKeyboard(win) &&
		matchesMediaQuery(win, REDUCED_MOTION_QUERY)
	);
}

function attach(win: Window, store: KeyboardStore): () => void {
	const viewport = win.visualViewport;
	store.height = measureKeyboardHeight(win);
	// Set while a step of a hide waits. The store keeps the height it reported,
	// so every reader lays out once, when the keyboard comes to rest.
	let stepTimer: ReturnType<typeof setTimeout> | null = null;
	let stepHeight = 0;
	let stepLimit = 0;
	const deliver = (height: number, timeStamp: number) => {
		if (height <= KEYBOARD_EPSILON && store.height > KEYBOARD_EPSILON) {
			store.startsAtHide = getTouches(win).starts;
		}
		store.height = height;
		const report: KeyboardHeightEvent = { type: 'viewport', height, timeStamp };
		for (const listener of [...store.listeners]) {
			listener(report);
		}
	};
	const onViewport = (event: Event) => {
		const height = measureKeyboardHeight(win);
		if (isHideStep(win, store.height, height)) {
			// A pan reports the same step again, and leaves the wait as it is.
			if (stepTimer != null && Math.abs(height - stepHeight) < KEYBOARD_EPSILON) {
				return;
			}
			const now = win.performance.now();
			if (stepTimer == null) {
				stepLimit = now + HIDE_STEP_LIMIT_MS;
			} else {
				clearTimeout(stepTimer);
			}
			stepHeight = height;
			// The report of none, a report back up, or a quiet spell ends the wait.
			stepTimer = setTimeout(
				() => {
					stepTimer = null;
					deliver(measureKeyboardHeight(win), win.performance.now());
				},
				Math.min(HIDE_STEP_WAIT_MS, stepLimit - now)
			);
			return;
		}
		if (stepTimer != null) {
			clearTimeout(stepTimer);
			stepTimer = null;
		}
		deliver(height, event.timeStamp);
	};
	viewport?.addEventListener('resize', onViewport);
	viewport?.addEventListener('scroll', onViewport);
	// Only the window's own resize reports: a window's own event has no node as
	// its target.
	const stopResize = subscribeInput(win, 'resize', (event) => {
		if (!isNode(event.target)) {
			onViewport(event);
		}
	});
	return () => {
		if (stepTimer != null) {
			clearTimeout(stepTimer);
			stepTimer = null;
		}
		viewport?.removeEventListener('resize', onViewport);
		viewport?.removeEventListener('scroll', onViewport);
		stopResize();
	};
}

// Focus moves are heard only while a subscriber asks for them. A viewport
// reader, such as a Tall BottomSheet's hook under any pointer, adds no focus
// listener.
function attachFocus(win: Window, store: KeyboardStore): () => void {
	const onFocus = (event: FocusEvent) => {
		const report: KeyboardHeightEvent = {
			type: event.type === 'focusin' ? 'focusin' : 'focusout',
			height: store.height,
			timeStamp: event.timeStamp,
			target: event.target,
			relatedTarget: event.relatedTarget
		};
		for (const listener of [...store.focusListeners]) {
			listener(report);
		}
	};
	const stopFocusIn = subscribeInput(win, 'focusin', onFocus);
	const stopFocusOut = subscribeInput(win, 'focusout', onFocus);
	return () => {
		stopFocusIn();
		stopFocusOut();
	};
}

/**
 * Calls `listener` with every report of `win`'s keyboard until the caller
 * runs the returned function. It reports the viewport's changes, and focus
 * moves too when the caller sets `focus`.
 */
export function subscribeKeyboardHeight(
	win: Window,
	listener: (event: KeyboardHeightEvent) => void,
	{ focus = false }: { focus?: boolean } = {}
): () => void {
	const store = storeOf(win);
	store.listeners.add(listener);
	if (store.detach == null) {
		store.detach = attach(win, store);
	}
	if (focus) {
		store.focusListeners.add(listener);
		if (store.detachFocus == null) {
			store.detachFocus = attachFocus(win, store);
		}
	}
	return () => {
		store.listeners.delete(listener);
		if (focus) {
			store.focusListeners.delete(listener);
			if (store.focusListeners.size === 0 && store.detachFocus != null) {
				store.detachFocus();
				store.detachFocus = null;
			}
		}
		if (store.listeners.size === 0 && store.detach != null) {
			store.detach();
			store.detach = null;
		}
	};
}

/**
 * Whether a finger is on `win`'s screen, from the input stream's count.
 */
export function isFingerOnScreen(win: Window): boolean {
	const startsAtHide = stores.get(win)?.startsAtHide;
	const touches = getTouches(win);
	return touches.fingers > 0 && (startsAtHide == null || touches.starts !== startsAtHide);
}

/**
 * `win`'s keyboard height. While the module listens, it is the height
 * measured at the last report.
 */
export function getKeyboardHeight(win: Window): number {
	const store = stores.get(win);
	return store?.detach != null ? store.height : measureKeyboardHeight(win);
}

/**
 * Whether focusing `element` brings up a keyboard for typing text. A control
 * with `inputmode="none"` brings up none.
 */
export function isTextEntryControl(element: Element | null): element is HTMLElement {
	// Reads the kind by name, so an element of another window (a same-origin
	// iframe, a Picture-in-Picture window) passes too.
	if (!isHTMLElement(element) || element.getAttribute('inputmode') === 'none') {
		return false;
	}
	if (element.localName === 'textarea') {
		const textArea = element as HTMLTextAreaElement;
		return !textArea.disabled && !textArea.readOnly;
	}
	if (element.localName === 'input') {
		const input = element as HTMLInputElement;
		return (
			!input.disabled &&
			!input.readOnly &&
			!NON_TEXT_INPUT_TYPES.has((input.getAttribute('type') ?? 'text').toLowerCase())
		);
	}
	return element.matches('[contenteditable]:not([contenteditable="false"])');
}

/** The text-entry control inside `container` that `target` is or labels. */
export function findTextEntryControl(
	target: EventTarget | null,
	container: HTMLElement
): HTMLElement | null {
	if (!isElement(target)) {
		return null;
	}

	const direct = target.closest(
		'input, textarea, [contenteditable]:not([contenteditable="false"])'
	);
	if (container.contains(direct) && isTextEntryControl(direct)) {
		return direct;
	}

	const label = target.closest('label');
	const control = isHTMLElement(label) ? label.control : null;
	return container.contains(control) && isTextEntryControl(control) ? control : null;
}

/** The caller's rules for refuseFocusReveal. */
export interface RefuseFocusRevealOptions {
	/** Whether to claim at all just now, checked on every blur. */
	isActive?: () => boolean;
	/** The control a focus move is heading to, when this caller claims it. */
	claim: (destination: EventTarget | null) => HTMLElement | null;
	/** Focus left `origin` for nothing (the keyboard's Done): park it, if at all. */
	park?: (origin: EventTarget | null) => void;
}

const focusTakeovers = sharedWeakMap<
	Document,
	{
		stop: () => void;
		callers: Set<(event: FocusEvent) => void>;
	}
>('keyboard/keyboard-height/focus-takeovers', 1);

/**
 * Delivers the focus moves `claim` accepts with `preventScroll`, so the
 * browser never reveals their destination itself. It stops when the caller
 * runs the returned function.
 */
export function refuseFocusReveal(
	doc: Document,
	{ isActive, claim, park }: RefuseFocusRevealOptions
): () => void {
	const onBlur = (event: FocusEvent) => {
		if (isActive != null && !isActive()) {
			return;
		}
		const destination = claim(event.relatedTarget);
		if (destination != null) {
			if (destination !== doc.activeElement) {
				destination.focus({ preventScroll: true });
			}
			return;
		}
		if (event.relatedTarget == null) {
			park?.(event.target);
		}
	};
	let shared = focusTakeovers.get(doc);
	if (shared == null) {
		const view = doc.defaultView;
		if (view == null) {
			return () => {};
		}
		const callers = new Set<(event: FocusEvent) => void>();
		const listener = (event: FocusEvent) => {
			for (const caller of [...callers]) {
				if (callers.has(caller)) {
					caller(event);
				}
			}
		};
		const stop = subscribeInput(view, 'blur', (event) => {
			if (isNode(event.target)) {
				listener(event);
			}
		});
		shared = { stop, callers };
		focusTakeovers.set(doc, shared);
	}
	shared.callers.add(onBlur);
	return () => {
		const current = focusTakeovers.get(doc);
		if (current == null || !current.callers.delete(onBlur)) {
			return;
		}
		if (current.callers.size === 0) {
			current.stop();
			focusTakeovers.delete(doc);
		}
	};
}

/**
 * Test-only: how many callers refuse the focus reveal in `doc`, through its
 * one shared subscription. Not part of the runtime API.
 *
 * @internal
 */
export function __focusTakeoverCallersForTest(doc: Document): number {
	return focusTakeovers.get(doc)?.callers.size ?? 0;
}

/** The caller's rules for watchRevealPan. */
export interface WatchRevealPanOptions {
	/** Whether the focused field is the caller's to keep in view. */
	owns: (focused: HTMLElement) => boolean;
	/** Called on every touch start, which ends the watch for the report. */
	onTouch?: () => void;
	/**
	 * Whether a document scroll can be part of the browser's reveal, which
	 * `putBack` then scrolls back too.
	 */
	documentScrollIsReveal?: boolean;
}

/** A watch for the browser's own reveal pan (see watchRevealPan). */
export interface RevealPanWatch {
	/** A report changed the keyboard's height: remember where everything sat. */
	report: () => void;
	/** Whether the visual viewport has since moved down as a reveal pan. */
	isRevealPan: (height: number) => boolean;
	/**
	 * Pans the visual viewport back to where it sat at the report, without
	 * scrolling the document.
	 */
	putBack: (anchor?: Element | null) => void;
	/** Ends the watch; the shared touch subscription goes with the last watch. */
	stop: () => void;
}

const touchStartWatches = sharedWeakMap<Document, { stop: () => void; watches: Set<() => void> }>(
	'keyboard/keyboard-height/touch-start-watches',
	1
);

function watchTouchStarts(doc: Document, onTouchStart: () => void): () => void {
	let shared = touchStartWatches.get(doc);
	if (shared == null) {
		const view = doc.defaultView;
		if (view == null) {
			return () => {};
		}
		const watches = new Set<() => void>();
		const stopStarts = subscribeInput(view, 'touchstart', () => {
			for (const watch of [...watches]) {
				watch();
			}
		});
		const stopEnds = subscribeInput(view, 'touchend', () => {});
		const stopCancels = subscribeInput(view, 'touchcancel', () => {});
		shared = {
			stop: () => {
				stopStarts();
				stopEnds();
				stopCancels();
			},
			watches
		};
		touchStartWatches.set(doc, shared);
	}
	shared.watches.add(onTouchStart);
	return () => {
		const current = touchStartWatches.get(doc);
		if (current == null || !current.watches.delete(onTouchStart)) {
			return;
		}
		if (current.watches.size === 0) {
			current.stop();
			touchStartWatches.delete(doc);
		}
	};
}

/**
 * Watches for the browser's own reveal pan after a keyboard report.
 */
export function watchRevealPan(
	win: Window,
	{ owns, onTouch, documentScrollIsReveal = false }: WatchRevealPanOptions
): RevealPanWatch {
	const doc = win.document;
	let atReport: { x: number; y: number; top: number; scale: number } | null = null;
	let touchedSinceReport = false;
	let isChromeReveal: boolean | null = null;
	const stopTouchStarts = watchTouchStarts(doc, () => {
		touchedSinceReport = true;
		onTouch?.();
	});
	return {
		report: () => {
			const viewport = win.visualViewport;
			atReport =
				viewport == null
					? null
					: {
							x: win.scrollX,
							y: win.scrollY,
							top: viewport.offsetTop,
							scale: viewport.scale
						};
			touchedSinceReport = isFingerOnScreen(win);
			isChromeReveal = null;
		},
		isRevealPan: (height) => {
			const viewport = win.visualViewport;
			const focused = doc.activeElement;
			return (
				viewport != null &&
				atReport != null &&
				!touchedSinceReport &&
				height > 0 &&
				viewport.offsetTop > atReport.top &&
				viewport.scale === atReport.scale &&
				focused instanceof HTMLElement &&
				isTextEntryControl(focused) &&
				owns(focused) &&
				((win.scrollX === atReport.x && win.scrollY === atReport.y) ||
					(documentScrollIsReveal &&
						(isChromeReveal ??= isCentringReveal(win, viewport, focused, atReport))))
			);
		},
		putBack: (anchor) => {
			isChromeReveal = null;
			const options: ScrollIntoViewOptions = {
				block: 'start',
				inline: 'nearest',
				behavior: 'instant'
			};
			if (
				documentScrollIsReveal &&
				atReport != null &&
				(win.scrollX !== atReport.x || win.scrollY !== atReport.y)
			) {
				win.scrollTo({
					left: atReport.x,
					top: atReport.y,
					behavior: 'instant'
				});
			}
			if (anchor != null) {
				anchor.scrollIntoView(options);
				return;
			}
			panVisualViewportTo(win, atReport?.top ?? 0);
		},
		stop: stopTouchStarts
	};
}

const CENTRING_SLACK_PX = 2;

function isCentringReveal(
	win: Window,
	viewport: VisualViewport,
	field: HTMLElement,
	atReport: { x: number; y: number }
): boolean {
	const box = field.getBoundingClientRect();
	const centring = (box.top + box.bottom) / 2 - viewport.height / 2;
	const root = win.document.scrollingElement ?? win.document.documentElement;
	const range = root.scrollHeight - root.clientHeight;
	const room = layoutViewportHeight(win) - viewport.height;
	const scroll = Math.min(range, Math.max(0, atReport.y + centring));
	const pan = Math.min(room, Math.max(0, centring));
	return (
		win.scrollX === atReport.x &&
		Math.abs(win.scrollY - scroll) <= CENTRING_SLACK_PX &&
		Math.abs(viewport.offsetTop - pan) <= CENTRING_SLACK_PX
	);
}

/**
 * Pans the visual viewport so its top sits `top` CSS px down the layout
 * viewport, without scrolling the document.
 */
export function panVisualViewportTo(win: Window, top: number): void {
	const doc = win.document;
	const probe = doc.createElement('div');
	probe.style.position = 'fixed';
	probe.style.left = '0';
	probe.style.top = `${top}px`;
	probe.style.width = '1px';
	probe.style.height = '1px';
	probe.style.visibility = 'hidden';
	probe.style.pointerEvents = 'none';
	(doc.body ?? doc.documentElement).append(probe);
	probe.scrollIntoView({
		block: 'start',
		inline: 'nearest',
		behavior: 'instant'
	});
	probe.remove();
}

/** The caller's rules for claimTapFocus. */
export interface ClaimTapFocusOptions {
	/** The control a touch on `target` would focus, when this caller claims it. */
	claim: (target: EventTarget | null) => HTMLElement | null;
	/**
	 * Focuses the claimed control for a tap that ended at (x, y) in the viewport.
	 */
	deliver: (
		control: HTMLElement,
		x: number,
		y: number,
		touch: { screenX: number; screenY: number; identifier: number }
	) => void;
}

/**
 * The tap route.
 */
export function claimTapFocus(
	region: HTMLElement,
	{ claim, deliver }: ClaimTapFocusOptions
): () => void {
	let start: { x: number; y: number; control: HTMLElement } | null = null;
	const stopFollowing = () => {
		start = null;
		region.removeEventListener('touchmove', onMove);
		region.removeEventListener('touchend', onEnd);
		region.removeEventListener('touchcancel', stopFollowing);
	};
	function onMove(event: TouchEvent) {
		const touch = event.touches[0];
		if (
			start == null ||
			event.touches.length !== 1 ||
			touch == null ||
			Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > PRESS_SLOP_PX
		) {
			stopFollowing();
		}
	}
	function onEnd(event: TouchEvent) {
		const touch = event.changedTouches[0];
		const tap = start;
		stopFollowing();
		if (tap == null || touch == null || !event.cancelable || claim(tap.control) !== tap.control) {
			return;
		}
		event.preventDefault();
		deliver(tap.control, touch.clientX, touch.clientY, touch);
		armClickGuard(region.ownerDocument, { takesLateMouse: true });
	}
	const onStart = (event: TouchEvent) => {
		if (start != null) {
			stopFollowing();
			return;
		}
		const touch = event.touches[0];
		const control = event.touches.length === 1 && touch != null ? claim(event.target) : null;
		if (control == null || touch == null) {
			return;
		}
		start = { x: touch.clientX, y: touch.clientY, control };
		region.addEventListener('touchmove', onMove, { passive: true });
		region.addEventListener('touchend', onEnd);
		region.addEventListener('touchcancel', stopFollowing);
	};
	region.addEventListener('touchstart', onStart, { passive: true });
	return () => {
		stopFollowing();
		region.removeEventListener('touchstart', onStart);
	};
}

function isTextControl(element: Element): element is HTMLTextAreaElement | HTMLInputElement {
	return element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement;
}

function placeTextControlCaret(
	control: HTMLTextAreaElement | HTMLInputElement,
	x: number,
	y: number
) {
	if (control.selectionStart == null) {
		return;
	}
	const caret = caretAt(control.ownerDocument, x, y, []);
	const offset = caret != null && caret.node === control ? caret.offset : control.value.length;
	control.setSelectionRange(offset, offset);
}

/**
 * Focuses without Safari's reveal and puts the caret under the finger.
 */
export function focusAtPoint(editable: HTMLElement, x: number, y: number): void {
	editable.focus({ preventScroll: true });
	if (isTextControl(editable)) {
		placeTextControlCaret(editable, x, y);
		return;
	}
	const doc = editable.ownerDocument;
	const caret = caretAt(doc, x, y, []);
	if (caret != null && editable.isContentEditable && editable.contains(caret.node)) {
		const range = doc.createRange();
		range.setStart(caret.node, caret.offset);
		range.collapse(true);
		const selection = doc.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
	}
}
