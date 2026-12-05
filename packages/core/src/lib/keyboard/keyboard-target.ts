// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file keyboard-target.ts
 * @input The keyboard module's reports and focus claim, the layout guide,
 *   rideKeyboard and the shared animator
 * @output The keyboard targets: their registry, followKeyboard for a docked
 *   or scrolling target, and keepFieldAboveKeyboard, a covered field's path.
 *   Also followsKeyboard, the touch gate, and deliverTap, a tap's delivery.
 *   Each scroll a reveal makes goes back when the keyboard goes
 * @position Keyboard module, internal to core. use-mobile-keyboard.svelte.ts calls it.
 */

import { animatorFor, type Animator } from '../motion/animator.js';
import { reducedMotionFade } from '../motion/reduced-motion.js';
import { isCoarsePointer } from '../utils/coarse-pointer.js';
import { getTouches, subscribeInput } from '../utils/input-stream.js';
import { layoutViewportHeight } from '../utils/layout-viewport.js';
import { nearestScroller, scrollingAncestor } from '../utils/scrolling-ancestor.js';
import { sharedWeakMap, sharedWeakSet } from '../utils/shared-realm.js';
import { isIosWebKit } from '../utils/touch-queries.js';
import {
	KEYBOARD_EPSILON,
	claimTapFocus,
	findTextEntryControl,
	focusAtPoint,
	getKeyboardHeight,
	isFingerOnScreen,
	isKeyboardMeasurable,
	isTextEntryControl,
	panVisualViewportTo,
	refuseFocusReveal,
	subscribeKeyboardHeight,
	watchRevealPan
} from './keyboard-height.js';
import {
	bringsUpKeyboard,
	getKeyboardLayoutGuide,
	hidesField,
	keyboardProfileOf
} from './keyboard-layout-guide.js';
import type { KeyboardTransition } from './keyboard-model.js';
import { distanceIntoBand } from './reveal-band.js';
import { rideKeyboard } from './ride-keyboard.js';

/**
 * How a target keeps a focused field above the keyboard: `'reveal'` scrolls
 * the field into place, and `'ride'` moves the target with the keyboard.
 */
export type KeyboardMove = 'reveal' | 'ride';

/**
 * The gap a field keeps above the keyboard's top edge, CSS px: the same
 * clearance a layer keeps above the keyboard.
 */
export const FIELD_OFFSET = 10;

/**
 * Chrome on Android pans the page itself if the keyboard still covers the
 * focused field about 100 to 170 ms after the report.
 */
export const FIELD_CLEARANCE_AT_REPORT = 4;

const targets = sharedWeakSet<Element>('keyboard/keyboard-target/targets', 1);

/** Registers `element` as a keyboard target until the returned call. */
export function registerKeyboardTarget(element: Element): () => void {
	targets.add(element);
	return () => {
		targets.delete(element);
	};
}

export { nearestScroller };

/** Whether a registered target holds `element`. */
export function isInsideKeyboardTarget(element: Element): boolean {
	for (let node = element.parentElement; node != null; node = node.parentElement) {
		if (targets.has(node)) {
			return true;
		}
	}
	return false;
}

function restingBottom(element: Element, animator: Animator): number {
	return element.getBoundingClientRect().bottom - animator.get('y');
}

/**
 * How far a ride has moved `element` from where its layout puts it, as the
 * page draws it now, CSS px. Reading the style creates no animator.
 */
export function drawnOffsetOf(element: Element): number {
	const view = element.ownerDocument.defaultView;
	const translate = view?.getComputedStyle(element).translate ?? '';
	return parseFloat(translate.split(' ')[1] ?? '') || 0;
}

/** Where an element sits among fixed containers (see fixedContainerOf). */
export type FixedContainer = { docked: HTMLElement } | 'fills-viewport' | 'floating' | null;

/**
 * How the nearest fixed-position ancestor of `element` meets the keyboard.
 */
export function fixedContainerOf(element: Element): FixedContainer {
	const view = element.ownerDocument.defaultView;
	const node = nearestFixedAncestor(element);
	if (view == null || node == null) {
		return null;
	}
	const dock = dockOf(node, view);
	return dock === 'docked' ? { docked: node } : dock;
}

function nearestFixedAncestor(element: Element): HTMLElement | null {
	const view = element.ownerDocument.defaultView;
	if (view == null) {
		return null;
	}
	for (let node = element.parentElement; node != null; node = node.parentElement) {
		if (view.getComputedStyle(node).position === 'fixed') {
			return node;
		}
	}
	return null;
}

function transformOffsetOf(element: Element, view: Window): number {
	const transform = view.getComputedStyle(element).transform;
	const matrix = /^matrix(3d)?\(([^)]*)\)$/.exec(transform);
	if (matrix == null) {
		return 0;
	}
	const values = (matrix[2] ?? '').split(',').map(Number);
	const y = matrix[1] == null ? values[5] : values[13];
	return y != null && Number.isFinite(y) ? y : 0;
}

function dockOf(node: HTMLElement, view: Window): 'docked' | 'fills-viewport' | 'floating' {
	const viewportBottom = layoutViewportHeight(view);
	const box = node.getBoundingClientRect();
	if (box.height >= viewportBottom - KEYBOARD_EPSILON) {
		return 'fills-viewport';
	}
	const bottom = box.bottom - drawnOffsetOf(node) - transformOffsetOf(node, view);
	return Math.abs(viewportBottom - bottom) <= KEYBOARD_EPSILON ? 'docked' : 'floating';
}

const riddenAnimators = sharedWeakMap<HTMLElement, Animator>(
	'keyboard/keyboard-target/ridden-animators',
	1
);

function hasOwnTranslate(node: HTMLElement, view: Window): boolean {
	const translate = view.getComputedStyle(node).translate;
	if (translate === '' || translate === 'none') {
		return false;
	}
	const ride = riddenAnimators.get(node);
	return ride == null || ride.get('y') === 0;
}

const POSITION_PROPERTIES = new Set([
	'transform',
	'translate',
	'top',
	'bottom',
	'inset',
	'inset-block',
	'inset-block-start',
	'inset-block-end'
]);

const KEYFRAME_FIELDS = new Set(['offset', 'computedOffset', 'easing', 'composite']);

function animatedProperties(animation: Animation): string[] {
	if ('transitionProperty' in animation) {
		return [String(animation.transitionProperty)];
	}
	const effect = animation.effect;
	if (effect == null || !('getKeyframes' in effect)) {
		return [];
	}
	const names = new Set<string>();
	for (const frame of (effect as KeyframeEffect).getKeyframes()) {
		for (const key of Object.keys(frame)) {
			if (!KEYFRAME_FIELDS.has(key)) {
				names.add(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`));
			}
		}
	}
	return [...names];
}

function isMovedByApp(node: HTMLElement): boolean {
	if (typeof node.getAnimations !== 'function') {
		return false;
	}
	const isRidden = riddenAnimators.has(node);
	return node.getAnimations().some((animation) => {
		if (animation.playState !== 'running') {
			return false;
		}
		const isTransition = 'transitionProperty' in animation;
		if (!isTransition && !('animationName' in animation)) {
			return false;
		}
		const properties = animatedProperties(animation);
		if (isRidden && isTransition && properties.every((property) => property === 'translate')) {
			return false;
		}
		return properties.some((property) => POSITION_PROPERTIES.has(property));
	});
}

function isDockedContainer(node: HTMLElement): boolean {
	const view = node.ownerDocument.defaultView;
	return (
		view != null &&
		view.getComputedStyle(node).position === 'fixed' &&
		dockOf(node, view) === 'docked'
	);
}

/**
 * The fixed container docked at the viewport's bottom edge that holds
 * `element`, or null.
 */
export function dockedAncestor(element: Element): HTMLElement | null {
	const container = fixedContainerOf(element);
	return container != null && typeof container === 'object' ? container.docked : null;
}

/**
 * How far a bottom edge at `bottom` sits under the keyboard's top, plus
 * `offset`, CSS px; 0 when it clears it.
 */
export function coveredBy(bottom: number, height: number, offset: number, win: Window): number {
	const covered = bottom + offset - (layoutViewportHeight(win) - height);
	return height > 0 && covered > KEYBOARD_EPSILON ? covered : 0;
}

function liftFor(
	target: HTMLElement,
	animator: Animator,
	height: number,
	offset: number,
	win: Window,
	isHostOwned: boolean
): number {
	if (!isHostOwned && (!isDockedContainer(target) || isMovedByApp(target))) {
		return 0;
	}
	const targetCovered = coveredBy(restingBottom(target, animator), height, 0, win);
	const field = focusedFieldIn(target);
	if (field != null) {
		if (!isHostOwned) {
			return targetCovered;
		}
		const fieldCovered = coveredBy(restingBottom(field, animator), height, offset, win);
		return Math.max(targetCovered, fieldCovered);
	}
	if (isTextEntryControl(target.ownerDocument.activeElement)) {
		return 0;
	}
	return animator.get('y') < 0 ? targetCovered : 0;
}

function scrollBy(
	scroller: Element,
	distance: number,
	win: Window,
	behavior: ScrollBehavior = 'instant'
): void {
	const doc = scroller.ownerDocument;
	if (scroller === (doc.scrollingElement ?? doc.documentElement)) {
		win.scrollBy({ top: distance, behavior });
	} else if (typeof scroller.scrollBy === 'function') {
		scroller.scrollBy({ top: distance, behavior });
	} else {
		scroller.scrollTop += distance;
	}
}

function scrollRangeOf(scroller: Element, win: Window): number {
	const doc = scroller.ownerDocument;
	const view =
		scroller === (doc.scrollingElement ?? doc.documentElement)
			? layoutViewportHeight(win)
			: scroller.clientHeight;
	return Math.max(0, scroller.scrollHeight - view);
}

function risesSmoothly(field: Element): boolean {
	return isIosWebKit(field.ownerDocument.defaultView) && reducedMotionFade(field) == null;
}

function bandOf(
	scroller: Element,
	height: number,
	offset: number,
	win: Window,
	shift = 0
): { top: number; bottom: number } {
	const doc = scroller.ownerDocument;
	const keyboardTop = layoutViewportHeight(win) - height;
	let top = 0;
	let bottom = height > KEYBOARD_EPSILON ? keyboardTop - offset : keyboardTop;
	if (scroller !== (doc.scrollingElement ?? doc.documentElement)) {
		const box = scroller.getBoundingClientRect();
		top = Math.max(top, box.top + shift);
		bottom = Math.min(bottom, box.bottom + shift);
	}
	return { top, bottom };
}

function revealDistance(
	field: Element,
	scroller: Element,
	height: number,
	offset: number,
	win: Window,
	shift = 0
): number {
	const band = bandOf(scroller, height, offset, win, shift);
	const box = field.getBoundingClientRect();
	return distanceIntoBand(box.top + shift, box.bottom + shift, band.top, band.bottom);
}

function sitsInBand(
	field: Element,
	scroller: Element,
	height: number,
	offset: number,
	win: Window,
	fieldShift = 0
): boolean {
	const band = bandOf(scroller, height, offset, win);
	const box = field.getBoundingClientRect();
	return (
		box.top + fieldShift >= band.top - KEYBOARD_EPSILON &&
		box.bottom + fieldShift <= band.bottom + KEYBOARD_EPSILON
	);
}

function reveal(
	field: Element,
	scroller: Element,
	height: number,
	offset: number,
	win: Window,
	canRise = true
): number {
	const distance = revealDistance(field, scroller, height, offset, win);
	if (Math.abs(distance) <= KEYBOARD_EPSILON) {
		return 0;
	}
	const now = scrollTopOf(scroller, win);
	const target = Math.min(Math.max(now + distance, 0), scrollRangeOf(scroller, win));
	const rises =
		canRise &&
		height > KEYBOARD_EPSILON &&
		Math.abs(target - now - distance) <= KEYBOARD_EPSILON &&
		sitsInBand(field, scroller, height, offset, win, -distance) &&
		risesSmoothly(field);
	const before = keyboardScrollTarget(scroller, win) ?? now;
	scrollBy(scroller, distance, win, rises ? 'smooth' : 'instant');
	if (height > KEYBOARD_EPSILON) {
		noteKeyboardScroll(scroller, before, win, rises ? target : undefined);
	}
	return rises ? target - scrollTopOf(scroller, win) : 0;
}

/**
 * Focuses the tapped field without the browser's reveal, then raises the
 * tap's click.
 */
export function deliverTap(
	control: HTMLElement,
	x: number,
	y: number,
	touch: { screenX: number; screenY: number; identifier: number }
): void {
	focusAtPoint(control, x, y);
	const view = control.ownerDocument.defaultView;
	const init: MouseEventInit = {
		bubbles: true,
		cancelable: true,
		composed: true,
		detail: 1,
		clientX: x,
		clientY: y,
		screenX: touch.screenX,
		screenY: touch.screenY
	};
	const PointerClick = view?.PointerEvent;
	const click =
		typeof PointerClick === 'function'
			? new PointerClick('click', {
					...init,
					pointerType: 'touch',
					isPrimary: true,
					pointerId: touch.identifier
				})
			: new (view?.MouseEvent ?? MouseEvent)('click', init);
	control.dispatchEvent(click);
}

/**
 * Puts back a pan the browser makes on its own after a keyboard report.
 */
export function watchPans(
	win: Window,
	owns: (focused: Element) => boolean,
	documentScrollIsReveal = false
): {
	report(height: number): void;
	expectPan(top: number): void;
	stop(): void;
} {
	const watch = watchRevealPan(win, { owns, documentScrollIsReveal });
	let lastHeight = getKeyboardHeight(win);
	let ownPanTop: number | null = null;
	return {
		report(height: number): void {
			const top = win.visualViewport?.offsetTop ?? 0;
			if (height !== lastHeight) {
				if (ownPanTop == null && lastHeight > KEYBOARD_EPSILON && watch.isRevealPan(height)) {
					watch.putBack();
				}
				lastHeight = height;
				watch.report();
			} else if (ownPanTop != null && Math.abs(top - ownPanTop) <= KEYBOARD_EPSILON) {
				ownPanTop = null;
				watch.report();
			} else if (watch.isRevealPan(height)) {
				watch.putBack();
			}
		},
		expectPan(top: number): void {
			ownPanTop = top;
		},
		stop: () => watch.stop()
	};
}

type PanWatch = ReturnType<typeof watchPans>;

function panIntoView(field: Element, offset: number, win: Window, pans: PanWatch): boolean {
	const viewport = win.visualViewport;
	if (viewport == null) {
		return false;
	}
	const box = field.getBoundingClientRect();
	const need = box.bottom + offset - (viewport.offsetTop + viewport.height);
	if (need <= KEYBOARD_EPSILON) {
		return true;
	}
	const room = layoutViewportHeight(win) - viewport.offsetTop - viewport.height;
	const pan = Math.min(need, room, box.top - viewport.offsetTop);
	if (pan <= KEYBOARD_EPSILON) {
		return false;
	}
	const top = viewport.offsetTop + pan;
	pans.expectPan(top);
	panVisualViewportTo(win, top);
	return pan >= need - KEYBOARD_EPSILON;
}

function focusedFieldIn(target: Element): HTMLElement | null {
	const active = target.ownerDocument.activeElement;
	return active != null &&
		active !== target &&
		target.contains(active) &&
		isTextEntryControl(active)
		? active
		: null;
}

/**
 * Whether `win` keeps fields above a keyboard at all: a top-level document
 * whose visual viewport shrinks for the keyboard, under a coarse primary
 * pointer.
 */
export function followsKeyboard(win: Window | null): win is Window {
	return win != null && isKeyboardMeasurable(win) && isCoarsePointer(win);
}

/** How followKeyboard moves its target. */
export interface FollowKeyboardOptions {
	move: KeyboardMove;
	/** The gap kept between the focused field and the keyboard, CSS px. */
	offset: number;
}

/**
 * Keeps the focused field inside `target` above the keyboard until the
 * returned call.
 */
export function followKeyboard(
	target: HTMLElement,
	{ move, offset }: FollowKeyboardOptions
): () => void {
	const doc = target.ownerDocument;
	const win = doc.defaultView;
	if (!followsKeyboard(win)) {
		return () => {};
	}
	const unregister = registerKeyboardTarget(target);
	const stopScrollBack = claimKeyboardScrollBack(win);
	const stopClaim = refuseFocusReveal(doc, {
		claim: (destination) =>
			destination instanceof win.HTMLElement &&
			destination !== target &&
			target.contains(destination) &&
			isTextEntryControl(destination)
				? destination
				: null
	});
	const stopTaps = claimTapFocus(target, {
		claim: (touched) => {
			const control = findTextEntryControl(touched, target);
			return control != null && control !== doc.activeElement ? control : null;
		},
		deliver: deliverTap
	});
	const stopMoving: (isFinal?: boolean) => void =
		move === 'ride'
			? rideWithKeyboard(target, offset, win, true)
			: revealWithKeyboard(target, () => focusedFieldIn(target), target, offset, win);
	return () => {
		stopMoving(true);
		stopTaps();
		stopClaim();
		stopScrollBack();
		unregister();
	};
}

type UnplacedField = 'document' | 'fixed' | 'keep';

function revealWithKeyboard(
	region: Element,
	field: () => Element | null,
	scroller: Element,
	offset: number,
	win: Window,
	unplaced: UnplacedField = 'keep'
): () => void {
	const doc = scroller.ownerDocument;
	const root = doc.scrollingElement ?? doc.documentElement;
	let isPlaced = true;
	let hasRevealed = false;
	let startsAtReveal = 0;
	const revealNow = (height: number) => {
		const focused = field();
		if (focused == null) {
			return;
		}
		hasRevealed = height > KEYBOARD_EPSILON;
		startsAtReveal = getTouches(win).starts;
		const rising = reveal(focused, scroller, height, offset, win);
		if (unplaced === 'keep') {
			return;
		}
		isPlaced = rising !== 0 || sitsInBand(focused, scroller, height, offset, win);
		if (isPlaced || height <= KEYBOARD_EPSILON) {
			return;
		}
		if (unplaced === 'document') {
			if (scroller !== root && reveal(focused, root, height, offset, win) !== 0) {
				isPlaced = true;
				return;
			}
		} else {
			const top = focused.getBoundingClientRect().top;
			const scrollY = win.scrollY;
			reveal(focused, root, height, offset, win, false);
			if (Math.abs(focused.getBoundingClientRect().top - top) <= KEYBOARD_EPSILON) {
				const scrolled = win.scrollY - scrollY;
				if (scrolled !== 0) {
					const before = win.scrollY;
					win.scrollBy({ top: -scrolled, behavior: 'instant' });
					noteKeyboardScroll(root, before, win);
				}
			}
		}
		isPlaced = panIntoView(focused, offset, win, pans);
	};
	const pans = watchPans(win, (focused) => focused === field() && isPlaced);
	let lastHeight = getKeyboardHeight(win);
	const isLaterPressDown = () => isFingerOnScreen(win) && getTouches(win).starts !== startsAtReveal;
	const stopReports = subscribeKeyboardHeight(win, (event) => {
		if (event.type === 'viewport') {
			if (Math.abs(event.height - lastHeight) > KEYBOARD_EPSILON) {
				lastHeight = event.height;
				if (!hasRevealed || !isLaterPressDown()) {
					revealNow(event.height);
				}
			}
			pans.report(event.height);
		}
	});
	const onFocusIn = () => {
		stopKeyboardScrollBack(win);
		revealNow(getKeyboardHeight(win));
	};
	region.addEventListener('focusin', onFocusIn);
	revealNow(getKeyboardHeight(win));
	return () => {
		stopReports();
		pans.stop();
		region.removeEventListener('focusin', onFocusIn);
	};
}

function exceedsRoom(container: HTMLElement, height: number, win: Window): boolean {
	return (
		height > KEYBOARD_EPSILON &&
		container.getBoundingClientRect().height > layoutViewportHeight(win) - height + KEYBOARD_EPSILON
	);
}

function focusedScrollerIn(container: HTMLElement): { field: Element; scroller: Element } | null {
	const field = focusedFieldIn(container);
	const scroller = field == null ? null : scrollingAncestor(field, container);
	return field == null || scroller == null ? null : { field, scroller };
}

function fieldLift(
	target: HTMLElement,
	animator: Animator,
	height: number,
	offset: number,
	win: Window
): number {
	if (!isDockedContainer(target) || isMovedByApp(target)) {
		return 0;
	}
	const overlap = coveredBy(restingBottom(target, animator), height, 0, win);
	const field = focusedFieldIn(target);
	if (field == null) {
		return isTextEntryControl(target.ownerDocument.activeElement)
			? 0
			: Math.min(Math.max(0, -animator.get('y')), overlap);
	}
	const need = coveredBy(restingBottom(field, animator), height, offset, win);
	return Math.min(need, overlap);
}

function clearanceAtReport(
	target: HTMLElement,
	animator: Animator,
	height: number,
	win: Window
): number | null {
	const field = focusedFieldIn(target);
	if (field == null) {
		return null;
	}
	const need = coveredBy(restingBottom(field, animator), height, FIELD_CLEARANCE_AT_REPORT, win);
	return need > 0 ? -need : null;
}

const currentRides = sharedWeakMap<HTMLElement, () => void>(
	'keyboard/keyboard-target/current-rides',
	1
);

function rideWithKeyboard(
	target: HTMLElement,
	offset: number,
	win: Window,
	isHostOwned: boolean
): (isFinal?: boolean) => void {
	currentRides.get(target)?.();
	const animator = animatorFor(target);
	riddenAnimators.set(target, animator);
	const guide = keyboardProfileOf(win) === 'chromium' ? getKeyboardLayoutGuide(win) : null;
	let state: 'riding' | 'waiting' | 'ended' = 'riding';
	let stopReports: (() => void) | null = null;
	let stopGuide: (() => void) | null = null;
	const pans = watchPans(win, (focused) => target.contains(focused), guide != null);
	let frame = 0;
	let pendingSlide: KeyboardTransition | null = null;
	const end = () => {
		state = 'ended';
		stopReports?.();
		stopGuide?.();
		stopReports = null;
		stopGuide = null;
		pans.stop();
		stopFocusIns();
		if (frame !== 0) {
			win.cancelAnimationFrame(frame);
			frame = 0;
		}
		if (currentRides.get(target) === end) {
			currentRides.delete(target);
		}
	};
	currentRides.set(target, end);
	const place = (height: number, transition: KeyboardTransition | null) => {
		if (state === 'ended') {
			return;
		}
		const isTooTall = !isHostOwned && exceedsRoom(target, height, win);
		const inside = isTooTall ? focusedScrollerIn(target) : null;
		const lift = !isTooTall
			? liftFor(target, animator, height, offset, win, isHostOwned)
			: inside == null
				? fieldLift(target, animator, height, offset, win)
				: 0;
		const y = lift > 0 ? -lift : 0;
		const revealBy =
			inside == null
				? 0
				: revealDistance(inside.field, inside.scroller, height, offset, win, y - animator.get('y'));
		if (inside != null && Math.abs(revealBy) > KEYBOARD_EPSILON) {
			scrollBy(inside.scroller, revealBy, win);
		}
		if (y !== 0 || animator.get('y') !== 0) {
			if (transition == null) {
				animator.set({ y });
			} else {
				const atReport =
					transition.kind === 'show' ? clearanceAtReport(target, animator, height, win) : null;
				if (atReport != null && y < atReport && atReport < animator.get('y')) {
					animator.set({ y: atReport });
				}
				rideKeyboard(animator, { y }, transition);
			}
		}
		if (state === 'waiting' && height <= KEYBOARD_EPSILON) {
			end();
		}
	};
	const placeOnNextFrame = (slide: KeyboardTransition | null) => {
		if (slide != null) {
			pendingSlide = slide;
		}
		if (frame !== 0) {
			return;
		}
		frame = win.requestAnimationFrame(() => {
			frame = 0;
			const next = pendingSlide;
			pendingSlide = null;
			place(next?.to ?? guide?.inset ?? getKeyboardHeight(win), next);
		});
	};
	stopReports = subscribeKeyboardHeight(win, (event) => {
		if (event.type === 'viewport') {
			if (guide == null) {
				placeOnNextFrame(null);
			}
			pans.report(event.height);
		}
	});
	if (guide != null) {
		stopGuide = guide.subscribe(placeOnNextFrame);
	}
	const stopFocusIns = subscribeInput(win, 'focusin', () => placeOnNextFrame(null));
	placeOnNextFrame(null);
	return (isFinal = false) => {
		if (state === 'ended') {
			return;
		}
		if (isFinal || getKeyboardHeight(win) <= KEYBOARD_EPSILON) {
			end();
			if (animator.get('y') !== 0) {
				animator.set({ y: 0 });
			}
		} else {
			state = 'waiting';
		}
	};
}

/** How keepFieldAboveKeyboard keeps its field clear. */
export interface KeepFieldAboveKeyboardOptions {
	/** The gap kept between the field and the keyboard, CSS px. */
	offset?: number;
}

function canBringUp(field: Element, scroller: Element, offset: number, win: Window): boolean {
	const range = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
	const box = field.getBoundingClientRect();
	if (range < box.top - scroller.getBoundingClientRect().top - KEYBOARD_EPSILON) {
		return false;
	}
	const height = getKeyboardHeight(win);
	if (height <= KEYBOARD_EPSILON) {
		return true;
	}
	const band = bandOf(scroller, height, offset, win);
	return band.bottom - band.top >= box.height - KEYBOARD_EPSILON;
}

function placementOf(
	field: HTMLElement,
	offset: number,
	win: Window
): { ride: HTMLElement } | { reveal: Element; unplaced: UnplacedField } | null {
	if (isInsideKeyboardTarget(field)) {
		return null;
	}
	const container = fixedContainerOf(field);
	if (container === 'floating' || container === 'fills-viewport') {
		return revealWithin(field, nearestFixedAncestor(field), offset, win);
	}
	if (container == null) {
		const scroller = nearestScroller(field);
		return scroller.scrollHeight > scroller.clientHeight
			? { reveal: scroller, unplaced: 'document' }
			: null;
	}
	const view = field.ownerDocument.defaultView;
	return view != null && hasOwnTranslate(container.docked, view)
		? revealWithin(field, container.docked, offset, win)
		: { ride: container.docked };
}

function revealWithin(
	field: HTMLElement,
	container: HTMLElement | null,
	offset: number,
	win: Window
): { reveal: Element; unplaced: UnplacedField } | null {
	const scroller = container == null ? null : scrollingAncestor(field, container);
	return scroller == null || !canBringUp(field, scroller, offset, win)
		? null
		: { reveal: scroller, unplaced: 'fixed' };
}

/**
 * Keeps `field` above the on-screen keyboard until the returned call.
 */
export function keepFieldAboveKeyboard(
	field: HTMLElement,
	{ offset = FIELD_OFFSET }: KeepFieldAboveKeyboardOptions = {}
): () => void {
	const doc = field.ownerDocument;
	const win = doc.defaultView;
	if (!followsKeyboard(win)) {
		return () => {};
	}
	const stopScrollBack = claimKeyboardScrollBack(win);
	const stopClaim = refuseFocusReveal(doc, {
		claim: (destination) =>
			destination === field && placementOf(field, offset, win) != null ? field : null
	});
	const stopTaps = claimTapFocus(field, {
		claim: () =>
			doc.activeElement !== field && placementOf(field, offset, win) != null ? field : null,
		deliver: deliverTap
	});
	let stopSession: ((isFinal?: boolean) => void) | null = null;
	let stoppedSession: ((isFinal?: boolean) => void) | null = null;
	const onFocus = () => {
		if (stopSession != null) {
			return;
		}
		const placement = placementOf(field, offset, win);
		if (placement == null) {
			return;
		}
		stopKeyboardScrollBack(win);
		stopSession =
			'ride' in placement
				? rideWithKeyboard(placement.ride, offset, win, false)
				: revealWithKeyboard(
						field,
						() => (doc.activeElement === field ? field : null),
						placement.reveal,
						offset,
						win,
						placement.unplaced
					);
	};
	const onBlur = () => {
		stopSession?.();
		stoppedSession = stopSession ?? stoppedSession;
		stopSession = null;
	};
	field.addEventListener('focus', onFocus);
	field.addEventListener('blur', onBlur);
	if (doc.activeElement === field) {
		onFocus();
	}
	return () => {
		field.removeEventListener('focus', onFocus);
		field.removeEventListener('blur', onBlur);
		stopSession?.(true);
		stoppedSession?.(true);
		stopSession = null;
		stoppedSession = null;
		stopTaps();
		stopClaim();
		stopScrollBack();
	};
}

interface AddedScroll {
	from: number;
	at: number | null;
	isBack: boolean;
}

const addedScrolls = sharedWeakMap<Window, Map<Element, AddedScroll>>(
	'keyboard/keyboard-target/scroll-back-added-scrolls',
	1
);
const stopsOf = sharedWeakMap<Window, () => void>('keyboard/keyboard-target/scroll-back-stops', 1);
const foldWaitsOf = sharedWeakMap<Window, () => void>(
	'keyboard/keyboard-target/scroll-back-fold-waits',
	1
);
const claimants = sharedWeakMap<Window, number>(
	'keyboard/keyboard-target/scroll-back-claimants',
	1
);

function claimKeyboardScrollBack(win: Window): () => void {
	claimants.set(win, (claimants.get(win) ?? 0) + 1);
	let isClaimed = true;
	return () => {
		if (!isClaimed) {
			return;
		}
		isClaimed = false;
		const left = (claimants.get(win) ?? 1) - 1;
		claimants.set(win, left);
		if (left === 0) {
			stopsOf.get(win)?.();
			foldWaitsOf.get(win)?.();
		}
	};
}

function isRoot(scroller: Element): boolean {
	const doc = scroller.ownerDocument;
	return scroller === (doc.scrollingElement ?? doc.documentElement);
}

function scrollTopOf(scroller: Element, win: Window): number {
	return isRoot(scroller) ? win.scrollY : scroller.scrollTop;
}

function scrollTopTo(scroller: Element, top: number, behavior: ScrollBehavior, win: Window): void {
	if (isRoot(scroller)) {
		win.scrollTo({ top, behavior });
	} else if (typeof scroller.scrollTo === 'function') {
		scroller.scrollTo({ top, behavior });
	} else {
		scroller.scrollTop = top;
	}
}

function noteKeyboardScroll(
	scroller: Element,
	before: number,
	win: Window,
	after = scrollTopOf(scroller, win)
): void {
	const now = after;
	const added = addedScrolls.get(win)?.get(scroller);
	if (added == null) {
		if (Math.abs(now - before) >= 0.5) {
			const scrolls = addedScrolls.get(win) ?? watchKeyboardGo(win);
			scrolls.set(scroller, { from: before, at: now, isBack: false });
		}
	} else if (added.at != null && Math.abs(before - added.at) <= KEYBOARD_EPSILON) {
		added.at = now;
	} else {
		added.at = null;
	}
}

function keyboardScrollTarget(scroller: Element, win: Window): number | null {
	const added = addedScrolls.get(win)?.get(scroller);
	if (added?.at == null) {
		return null;
	}
	const now = scrollTopOf(scroller, win);
	const low = Math.min(added.from, added.at) - KEYBOARD_EPSILON;
	const high = Math.max(added.from, added.at) + KEYBOARD_EPSILON;
	return now >= low && now <= high ? added.at : null;
}

function watchKeyboardGo(win: Window): Map<Element, AddedScroll> {
	const scrolls = new Map<Element, AddedScroll>();
	const stopReports = subscribeKeyboardHeight(win, (event) => {
		if (event.type === 'viewport' && event.height <= KEYBOARD_EPSILON) {
			end();
			scrollBack(win, scrolls);
		}
	});
	let settle: number | null = null;
	const stopBlurs = isIosWebKit(win.document.defaultView) ? watchBlurs() : [];
	function watchBlurs(): (() => void)[] {
		return [
			subscribeInput(win, 'touchstart', () => {}),
			subscribeInput(win, 'touchend', () => {}),
			subscribeInput(win, 'touchcancel', () => {}),
			subscribeInput(win, 'focusout', () => {
				if (settle != null) {
					win.clearTimeout(settle);
				}
				settle = win.setTimeout(() => {
					settle = null;
					const active = win.document.activeElement;
					if (
						getTouches(win).fingers === 0 &&
						(active == null || (!bringsUpKeyboard(active) && !hidesField(active)))
					) {
						scrollBackAtBlur(win, scrolls);
					}
				}, 0);
			})
		];
	}
	function end() {
		stopReports();
		for (const stop of stopBlurs) {
			stop();
		}
		if (settle != null) {
			win.clearTimeout(settle);
			settle = null;
		}
		addedScrolls.delete(win);
		stopsOf.delete(win);
	}
	addedScrolls.set(win, scrolls);
	stopsOf.set(win, end);
	return scrolls;
}

function scrollBackAtBlur(win: Window, scrolls: Map<Element, AddedScroll>): void {
	for (const [scroller, added] of scrolls) {
		if (
			added.at == null ||
			reducedMotionFade(scroller) != null ||
			Math.abs(scrollTopOf(scroller, win) - added.at) > KEYBOARD_EPSILON
		) {
			continue;
		}
		added.at = added.from;
		added.isBack = true;
		scrollTopTo(scroller, added.from, 'smooth', win);
	}
}

function stopKeyboardScrollBack(win: Window): void {
	for (const [scroller, added] of addedScrolls.get(win) ?? []) {
		if (!added.isBack) {
			continue;
		}
		const top = scrollTopOf(scroller, win);
		scrollTopTo(scroller, top, 'instant', win);
		added.at = top;
		added.isBack = false;
	}
}

function scrollBack(win: Window, scrolls: Map<Element, AddedScroll>): void {
	for (const [scroller, { from, at, isBack }] of scrolls) {
		if (at == null || isBack || !scroller.isConnected) {
			continue;
		}
		const top = scrollTopOf(scroller, win);
		if (Math.abs(top - at) <= KEYBOARD_EPSILON) {
			scrollTopTo(scroller, from, scrollBackBehavior(scroller), win);
		} else if (isRoot(scroller) && Math.abs(top - from) <= KEYBOARD_EPSILON) {
			awaitFoldedReveal(win, scroller, from, at);
		}
	}
	scrolls.clear();
}

function scrollBackBehavior(scroller: Element): ScrollBehavior {
	return reducedMotionFade(scroller) == null ? 'smooth' : 'instant';
}

const FOLD_WAIT_MS = 1000;

function awaitFoldedReveal(win: Window, scroller: Element, from: number, at: number): void {
	const doc = win.document;
	const stopScroll = subscribeInput(win, 'scroll', (event) => {
		if (event.target !== doc && event.target !== win) {
			return;
		}
		stop();
		if (Math.abs(scrollTopOf(scroller, win) - at) <= KEYBOARD_EPSILON) {
			scrollTopTo(scroller, from, scrollBackBehavior(scroller), win);
		}
	});
	const stopTouch = subscribeInput(win, 'touchstart', () => stop());
	const stopKeyboard = subscribeKeyboardHeight(win, (event) => {
		if (event.type === 'viewport' && event.height > KEYBOARD_EPSILON) {
			stop();
		}
	});
	const timer = win.setTimeout(stop, FOLD_WAIT_MS);
	foldWaitsOf.get(win)?.();
	foldWaitsOf.set(win, stop);
	function stop() {
		win.clearTimeout(timer);
		stopScroll();
		stopTouch();
		stopKeyboard();
		if (foldWaitsOf.get(win) === stop) {
			foldWaitsOf.delete(win);
		}
	}
}
