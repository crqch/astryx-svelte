// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file use-mobile-keyboard.svelte.ts
 * @input A target getter and its scroll area, the keyboard module's reports
 *   and focus claim, and the layout guide
 * @output useMobileKeyboard, which keeps a focused field in the target above
 *   the on-screen keyboard and returns the inset and a dismiss
 * @position Keyboard module, internal to core.
 */

import { flushSync, untrack } from 'svelte';
import { useMediaQuery } from '../hooks/use-media-query.svelte.js';
import { animatorFor, type Animator, type MotionHandle } from '../motion/animator.js';
import { KEYBOARD_SPRING } from '../motion/uikit/springs.js';
import { deepActiveElement } from '../utils/flat-tree.js';
import { subscribeInput } from '../utils/input-stream.js';
import { layoutViewportHeight } from '../utils/layout-viewport.js';
import { isDocument, isNode } from '../utils/node-type.js';
import { observeResize } from '../internal/shared-resize-observer.js';
import { sharedState } from '../utils/shared-realm.js';
import { TOUCH_QUERY } from '../utils/touch-queries.js';
import {
	KEYBOARD_EPSILON,
	findTextEntryControl,
	getKeyboardHeight,
	isKeyboardMeasurable,
	isTextEntryControl,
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
import {
	FIELD_CLEARANCE_AT_REPORT,
	FIELD_OFFSET,
	drawnOffsetOf,
	followKeyboard,
	keepFieldAboveKeyboard,
	registerKeyboardTarget,
	type KeyboardMove
} from './keyboard-target.js';
import { distanceIntoBand } from './reveal-band.js';
import { rideKeyboard } from './ride-keyboard.js';

/** How a target keeps a focused field above the on-screen keyboard. */
export interface MobileKeyboardOptions {
	move?: KeyboardMove;
	inset?: boolean;
	offset?: number;
	isEnabled?: boolean;
	isExpanded?: boolean;
	isOpen?: boolean;
	isPageScrollLocked?: boolean;
}

/** What useMobileKeyboard returns. */
export interface MobileKeyboard {
	/** The inset the target lays out at its scroller's content end, CSS px. */
	readonly inset: number;
	/**
	 * Dismisses the keyboard, keeping the inset while the keyboard goes.
	 */
	readonly dismiss: (focusTarget?: HTMLElement) => void;
}

interface KeyboardGeometry {
	bodyBottom: number;
}

function getObstructionTop(): number {
	return layoutViewportHeight(window) - getKeyboardHeight(window);
}

const reveals = sharedState('keyboard/use-mobile-keyboard/reveals-at-report', 1, () => ({
	atReport: new WeakSet<Window>()
}));

/** Forgets every window's recorded reveal, for tests. */
export function __resetRevealsAtReportForTest(): void {
	reveals.atReport = new WeakSet<Window>();
}

function overlapOf(bodyBottom: number, obstructionTop: number): number {
	const overlap = bodyBottom - obstructionTop;
	return overlap > KEYBOARD_EPSILON ? overlap : 0;
}

function isVisualViewportRecovered(): boolean {
	return getKeyboardHeight(window) <= 0.5;
}

function mayKeepKeyboard(): boolean {
	const target = deepActiveElement(document);
	return target != null && (bringsUpKeyboard(target) || hidesField(target));
}

/**
 * Keeps a focused field in `getTarget()`'s element above the on-screen
 * keyboard.
 */
export function useMobileKeyboard(
	getTarget: () => HTMLElement | null,
	getOptions?: () => MobileKeyboardOptions
): MobileKeyboard {
	let keyboardInset = $state(0);
	let hasKeyboardLayout = false;
	let retainKeyboardLayout = false;
	const isTouch = useMediaQuery(() => TOUCH_QUERY);

	function readOptions(): Required<
		Pick<
			MobileKeyboardOptions,
			'inset' | 'offset' | 'isEnabled' | 'isExpanded' | 'isOpen' | 'isPageScrollLocked'
		>
	> & {
		move?: KeyboardMove;
	} {
		const opts = getOptions?.() ?? {};
		return {
			move: opts.move,
			inset: opts.inset ?? false,
			offset: opts.offset ?? FIELD_OFFSET,
			isEnabled: opts.isEnabled ?? true,
			isExpanded: opts.isExpanded ?? true,
			isOpen: opts.isOpen ?? true,
			isPageScrollLocked: opts.isPageScrollLocked ?? false
		};
	}

	function dismiss(focusTarget?: HTMLElement): void {
		const { isEnabled } = untrack(readOptions);
		const target = untrack(getTarget);
		const activeElement = document.activeElement;
		if (
			!isEnabled ||
			target == null ||
			!(activeElement instanceof HTMLElement) ||
			activeElement === target ||
			!target.contains(activeElement)
		) {
			return;
		}
		retainKeyboardLayout = hasKeyboardLayout;
		if (focusTarget == null) {
			activeElement.blur();
		} else {
			focusTarget.focus({ preventScroll: true });
		}
	}

	$effect(() => {
		const { isEnabled, isOpen } = readOptions();
		if (isEnabled && !isOpen) {
			dismiss();
		}
	});

	// A docked target, a scroller or a field, which moves no inset.
	$effect(() => {
		const target = getTarget();
		const { isEnabled, move, inset: reservesInset, offset } = readOptions();
		if (target == null || !isEnabled || reservesInset || !isTouch.matches) {
			return;
		}
		return move == null
			? keepFieldAboveKeyboard(target, { offset })
			: followKeyboard(target, { move, offset });
	});

	// Sheet / inset-reserving mode.
	$effect(() => {
		const sheet = getTarget();
		const { isEnabled, inset: reservesInset, isPageScrollLocked, offset } = readOptions();
		const touch = isTouch.matches;
		if (sheet == null || !isEnabled || !reservesInset) {
			return;
		}
		const body = sheet.querySelector<HTMLElement>('[data-scroll-axis]');
		if (body == null) {
			return;
		}
		const unregister = registerKeyboardTarget(sheet);

		let keyboardGeometry: KeyboardGeometry | null = null;
		let smoothTarget: number | null = null;
		let laidOutInset = 0;
		let insetRange = 0;
		const guide =
			touch && keyboardProfileOf(window) === 'chromium' ? getKeyboardLayoutGuide(window) : null;
		const contentAnimator = (): Animator | null => {
			const content = body.firstElementChild;
			return guide != null && content instanceof HTMLElement ? animatorFor(content) : null;
		};
		const rideOffset = () => {
			const content = body.firstElementChild;
			return content instanceof HTMLElement ? drawnOffsetOf(content) : 0;
		};
		const showOnSlide = (atReport: boolean): KeyboardTransition | null => {
			const transition = guide?.transition;
			return transition != null &&
				transition.kind === 'show' &&
				transition.animated &&
				transition.curve != null &&
				(atReport || performance.now() < transition.start + transition.curve.durationMs)
				? transition
				: null;
		};
		let heldHide: {
			readonly release: () => void;
			readonly onReveal?: () => boolean;
		} | null = null;
		let documentScrollAtKeyboard: { x: number; y: number } | null = null;
		let keyboardObstructionTop: number | null = null;
		let bodyScrollTopAtKeyboard: number | null = null;
		const ownsFocusTransitions = touch && isKeyboardMeasurable(window);

		const writeInset = (inset: number) => {
			const changes = inset !== laidOutInset;
			const rangeBefore = changes ? body.scrollHeight : 0;
			laidOutInset = inset;
			flushSync(() => {
				keyboardInset = inset;
			});
			if (changes) {
				insetRange = inset === 0 ? 0 : Math.max(0, insetRange + body.scrollHeight - rangeBefore);
			}
		};

		const clearKeyboardLayout = () => {
			writeInset(0);
			if (bodyScrollTopAtKeyboard != null) {
				smoothTarget = null;
				body.scrollTop = bodyScrollTopAtKeyboard;
			}
			keyboardGeometry = null;
			keyboardObstructionTop = null;
			bodyScrollTopAtKeyboard = null;
			documentScrollAtKeyboard = null;
			hasKeyboardLayout = false;
			retainKeyboardLayout = false;
		};

		const scrollBodyBy = (
			distance: number,
			smoothly: boolean,
			ride: KeyboardTransition | null = null,
			within: number | null = null
		) => {
			smoothTarget = null;
			const animator = ride == null ? null : contentAnimator();
			if (ride != null && animator != null) {
				const before = body.scrollTop;
				body.scrollTop = before + distance;
				const moved = body.scrollTop - before;
				if (moved !== 0) {
					const from = animator.get('y', ride.start) + moved;
					animator.set({ y: within == null ? from : Math.min(from, within) });
					rideKeyboard(animator, { y: 0 }, ride, { entrance: within != null });
				}
				return;
			}
			if (typeof body.scrollBy !== 'function') {
				body.scrollTop += distance;
				return;
			}
			const reduceMotion =
				typeof window.matchMedia === 'function' &&
				window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			const behavior = smoothly && !reduceMotion ? 'smooth' : 'instant';
			if (behavior === 'smooth') {
				smoothTarget = body.scrollTop + distance;
			}
			body.scrollBy({
				top: distance,
				behavior
			});
		};

		const smoothDistanceLeft = () => {
			if (smoothTarget == null) {
				return 0;
			}
			const maxScroll = Math.max(body.scrollTop, body.scrollHeight - body.clientHeight);
			const target = Math.min(smoothTarget, maxScroll);
			const left = target - body.scrollTop;
			return Math.abs(left) < 1 ? 0 : left;
		};

		const scrollControlIntoSafeArea = (
			control: HTMLElement,
			smoothly: boolean,
			ride: KeyboardTransition | null = null
		) => {
			const measuredBodyRect = body.getBoundingClientRect();
			const measuredControlRect = control.getBoundingClientRect();
			const obstructionTop = getObstructionTop();
			const overlap = overlapOf(measuredBodyRect.bottom, obstructionTop);
			const clearance = overlap > 0 ? offset : 0;
			const safeTop = measuredBodyRect.top;
			const safeBottom = Math.min(measuredBodyRect.bottom, obstructionTop - clearance);

			const pending = smoothDistanceLeft() + rideOffset();
			const controlBottom = measuredControlRect.bottom - pending;
			const controlTop = measuredControlRect.top - pending;
			const distance = distanceIntoBand(controlTop, controlBottom, safeTop, safeBottom);
			if (distance > 0) {
				scrollBodyBy(
					distance,
					smoothly,
					ride,
					Math.max(0, obstructionTop - safeBottom - FIELD_CLEARANCE_AT_REPORT)
				);
			} else if (distance < 0) {
				scrollBodyBy(distance, smoothly, ride);
			}
		};

		const applyKeyboardGeometry = (geometry: KeyboardGeometry) => {
			const obstructionTop = getObstructionTop();
			if (isVisualViewportRecovered()) {
				clearKeyboardLayout();
				return;
			}
			const overlap = overlapOf(geometry.bodyBottom, obstructionTop);
			if (overlap === 0) {
				clearKeyboardLayout();
				return;
			}
			const inset = Math.max(0, geometry.bodyBottom - (obstructionTop - offset));
			writeInset(inset);
		};

		const claimFocusTransitions = () =>
			refuseFocusReveal(document, {
				isActive: () => untrack(readOptions).isExpanded,
				claim: (destination) => findTextEntryControl(destination, body),
				park: (origin) => {
					if (untrack(readOptions).isOpen && findTextEntryControl(origin, body)) {
						sheet.focus({ preventScroll: true });
					}
				}
			});

		const revealFocusedControl = (atReport = false) => {
			if (heldHide != null && heldHide.onReveal?.() !== true) {
				return;
			}
			const obstructionTop = getObstructionTop();
			const activeElement = document.activeElement;
			const focusedControl =
				activeElement instanceof HTMLElement &&
				body.contains(activeElement) &&
				isTextEntryControl(activeElement)
					? activeElement
					: null;
			const isExpanded = untrack(readOptions).isExpanded;
			if (hasKeyboardLayout && isVisualViewportRecovered()) {
				const settle = keepDrawnPlace();
				clearKeyboardLayout();
				if (isExpanded && focusedControl != null) {
					scrollControlIntoSafeArea(focusedControl, false);
				}
				settle();
				return;
			}
			if (!isExpanded || focusedControl == null) {
				if (retainKeyboardLayout && keyboardGeometry) {
					const settle = keepDrawnPlace();
					applyKeyboardGeometry(keyboardGeometry);
					settle();
					if (isExpanded && hasKeyboardLayout && !mayKeepKeyboard()) {
						holdThroughUnguidedHide();
					}
					return;
				}
				clearKeyboardLayout();
				return;
			}

			if (
				hasKeyboardLayout &&
				keyboardObstructionTop != null &&
				obstructionTop > keyboardObstructionTop + 0.5 &&
				bodyScrollTopAtKeyboard != null
			) {
				smoothTarget = null;
				body.scrollTop = bodyScrollTopAtKeyboard;
				keyboardObstructionTop = obstructionTop;
			}

			retainKeyboardLayout = false;

			const measuredBodyRect = body.getBoundingClientRect();
			const overlap = overlapOf(measuredBodyRect.bottom, obstructionTop);
			const clearance = overlap > 0 ? offset : 0;
			keyboardGeometry = overlap > 0 ? { bodyBottom: measuredBodyRect.bottom } : null;
			if (overlap > 0 && !hasKeyboardLayout) {
				keyboardObstructionTop = obstructionTop;
				bodyScrollTopAtKeyboard = body.scrollTop;
				if (isPageScrollLocked) {
					documentScrollAtKeyboard = { x: window.scrollX, y: window.scrollY };
				}
			}
			hasKeyboardLayout = overlap > 0;

			const inset =
				overlap > 0 ? Math.max(0, measuredBodyRect.bottom - (obstructionTop - clearance)) : 0;
			writeInset(inset);

			scrollControlIntoSafeArea(
				focusedControl,
				overlap > 0 && !reveals.atReport.has(window),
				overlap > 0 ? showOnSlide(atReport) : null
			);
		};

		const restingScrollTop = (): number => {
			const scrollTop = body.scrollTop;
			const maxAtRest = Math.max(0, body.scrollHeight - insetRange - body.clientHeight);
			let resting = Math.min(maxAtRest, bodyScrollTopAtKeyboard ?? scrollTop);
			const active = document.activeElement;
			if (
				untrack(readOptions).isExpanded &&
				active instanceof HTMLElement &&
				body.contains(active) &&
				isTextEntryControl(active)
			) {
				const bodyRect = body.getBoundingClientRect();
				const rect = active.getBoundingClientRect();
				const shift = scrollTop - resting - rideOffset();
				if (rect.bottom + shift > bodyRect.bottom) {
					resting += rect.bottom + shift - bodyRect.bottom;
				} else if (rect.top + shift < bodyRect.top) {
					resting += rect.top + shift - bodyRect.top;
				}
				resting = Math.min(maxAtRest, Math.max(0, resting));
			}
			return resting;
		};

		const unguidedAnimator = (): Animator | null => {
			const content = body.firstElementChild;
			return ownsFocusTransitions && guide == null && content instanceof HTMLElement
				? animatorFor(content)
				: null;
		};
		const rideKeyboardSpring = (animator: Animator, y: number): MotionHandle => {
			return animator.animate({ y }, { spring: KEYBOARD_SPRING });
		};
		const keepDrawnPlace = (): (() => void) => {
			const animator = unguidedAnimator();
			if (animator == null) {
				return () => {};
			}
			const drawnBefore = animator.get('y') - body.scrollTop;
			return () => {
				const y = drawnBefore + body.scrollTop;
				if (Math.abs(y - animator.get('y')) < 0.5) {
					return;
				}
				animator.set({ y });
				void rideKeyboardSpring(animator, 0);
			};
		};

		const holdThroughUnguidedHide = () => {
			const animator = unguidedAnimator();
			if (animator == null || heldHide != null) {
				return;
			}
			const drop = body.scrollTop - restingScrollTop();
			if (drop === 0) {
				return;
			}
			const hold = {
				release: () => {
					if (heldHide === hold) {
						heldHide = null;
					}
				},
				onReveal: () => {
					const active = document.activeElement;
					if (active instanceof HTMLElement && body.contains(active) && mayKeepKeyboard()) {
						hold.release();
						void rideKeyboardSpring(animator, 0);
						return true;
					}
					if (isVisualViewportRecovered()) {
						hold.release();
						const y = animator.get('y');
						const velocity = animator.getVelocity('y');
						const scrollBefore = body.scrollTop;
						clearKeyboardLayout();
						const shift = scrollBefore - body.scrollTop;
						if (Math.abs(y - shift) < 0.5) {
							animator.set({ y: 0 });
						} else {
							animator.set({ y: y - shift });
							void animator.animate(
								{ y: 0 },
								{ spring: KEYBOARD_SPRING, velocity: { y: velocity } }
							);
						}
					}
					return false;
				}
			};
			heldHide = hold;
			void rideKeyboardSpring(animator, drop);
		};

		const holdInsetThrough = (transition: KeyboardTransition) => {
			heldHide?.release();
			const animator = contentAnimator();
			const drop = body.scrollTop - restingScrollTop();
			const handle =
				animator != null && drop !== 0 ? rideKeyboard(animator, { y: drop }, transition) : null;
			let timer: ReturnType<typeof setTimeout> | undefined;
			let landed = false;
			const commit = () => {
				revealFocusedControl();
				animator?.set({ y: 0 });
			};
			const hold = {
				release: () => {
					clearTimeout(timer);
					if (heldHide === hold) {
						heldHide = null;
					}
				},
				onReveal: () => {
					if (landed && isVisualViewportRecovered()) {
						hold.release();
						commit();
					}
					return false;
				}
			};
			heldHide = hold;
			const land = () => {
				if (heldHide !== hold) {
					return;
				}
				landed = true;
				if (hasKeyboardLayout && !isVisualViewportRecovered()) {
					return;
				}
				hold.release();
				commit();
			};
			if (handle == null) {
				const end = transition.start + (transition.curve?.durationMs ?? 0);
				timer = setTimeout(land, Math.max(0, end - performance.now()));
			} else {
				void handle.finished.then(land);
			}
		};

		const unsubscribeGuide = guide?.subscribe((transition) => {
			if (transition.curve == null) {
				return;
			}
			if (transition.kind === 'hide') {
				if (hasKeyboardLayout && transition.animated) {
					holdInsetThrough(transition);
				}
				return;
			}
			if (heldHide != null) {
				heldHide.release();
				const animator = contentAnimator();
				if (animator != null) {
					rideKeyboard(animator, { y: 0 }, transition);
				}
			}
		});

		let animationFrame = 0;
		const scheduleReveal = () => {
			cancelAnimationFrame(animationFrame);
			animationFrame = requestAnimationFrame(() => revealFocusedControl());
		};

		const handleDocumentScroll = () => {
			const expected = documentScrollAtKeyboard;
			if (expected == null || (window.scrollX === expected.x && window.scrollY === expected.y)) {
				return;
			}
			window.scrollTo(expected.x, expected.y);
			const activeElement = document.activeElement;
			if (
				activeElement instanceof HTMLElement &&
				body.contains(activeElement) &&
				isTextEntryControl(activeElement)
			) {
				scrollControlIntoSafeArea(activeElement, false);
			}
		};

		let stopObserving: (() => void)[] = [];
		const refreshObservedLayout = () => {
			if (typeof ResizeObserver === 'undefined') {
				return;
			}
			for (const stop of stopObserving) {
				stop();
			}
			stopObserving = [];

			const targets = new Set<Element>([body, sheet]);
			for (const child of body.children) {
				targets.add(child);
			}
			const activeElement = document.activeElement;
			if (activeElement instanceof HTMLElement && body.contains(activeElement)) {
				for (
					let element: HTMLElement | null = activeElement;
					element && element !== body;
					element = element.parentElement
				) {
					targets.add(element);
				}
			}
			for (const target of targets) {
				stopObserving.push(observeResize(target, scheduleReveal));
			}
		};
		const mutationObserver =
			typeof MutationObserver === 'undefined'
				? null
				: new MutationObserver((records) => {
						if (records.every((record) => record.type === 'attributes' && record.target === body)) {
							return;
						}
						refreshObservedLayout();
						scheduleReveal();
					});
		const handleFocusIn = () => {
			refreshObservedLayout();
			scheduleReveal();
		};
		const handleFocusOut = () => {
			retainKeyboardLayout = hasKeyboardLayout;
			scheduleReveal();
		};
		const handleSheetTransitionEnd = (event: TransitionEvent) => {
			if (event.target === sheet && event.propertyName === 'transform') {
				scheduleReveal();
			}
		};

		const stopClaiming = ownsFocusTransitions ? claimFocusTransitions() : null;
		let lastHeight = getKeyboardHeight(window);
		const revealPan = touch
			? watchRevealPan(window, {
					owns: (focused) => hasKeyboardLayout && body.contains(focused),
					onTouch: () => {
						smoothTarget = null;
					}
				})
			: null;
		const unsubscribe = subscribeKeyboardHeight(window, (event) => {
			if (event.type !== 'viewport') {
				return;
			}
			if (event.height !== lastHeight) {
				lastHeight = event.height;
				revealPan?.report();
				cancelAnimationFrame(animationFrame);
				revealFocusedControl(true);
				return;
			}
			if (revealPan?.isRevealPan(event.height) === true) {
				reveals.atReport.add(window);
				cancelAnimationFrame(animationFrame);
				const distanceLeft = smoothDistanceLeft();
				if (distanceLeft === 0) {
					revealFocusedControl();
				}
				const activeElement = document.activeElement;
				const dialog = sheet.closest('dialog');
				if (
					dialog != null &&
					activeElement instanceof HTMLElement &&
					activeElement.getBoundingClientRect().bottom - rideOffset() - distanceLeft <=
						getObstructionTop()
				) {
					revealPan?.putBack(dialog);
				}
				return;
			}
			scheduleReveal();
		});
		body.addEventListener('focusin', handleFocusIn);
		body.addEventListener('focusout', handleFocusOut);
		sheet.addEventListener('transitionend', handleSheetTransitionEnd);
		const stopDocumentScroll = subscribeInput(window, 'scroll', (event) => {
			const target = event.target;
			if (!isNode(target) || isDocument(target)) {
				handleDocumentScroll();
			}
		});
		mutationObserver?.observe(body, {
			attributes: true,
			characterData: true,
			childList: true,
			subtree: true
		});
		refreshObservedLayout();
		scheduleReveal();

		return () => {
			unregister();
			cancelAnimationFrame(animationFrame);
			stopClaiming?.();
			unsubscribe();
			unsubscribeGuide?.();
			heldHide?.release();
			(contentAnimator() ?? unguidedAnimator())?.set({ y: 0 });
			revealPan?.stop();
			body.removeEventListener('focusin', handleFocusIn);
			body.removeEventListener('focusout', handleFocusOut);
			sheet.removeEventListener('transitionend', handleSheetTransitionEnd);
			stopDocumentScroll();
			for (const stop of stopObserving) {
				stop();
			}
			mutationObserver?.disconnect();
			keyboardInset = 0;
			hasKeyboardLayout = false;
			retainKeyboardLayout = false;
		};
	});

	return {
		get inset() {
			return keyboardInset;
		},
		dismiss
	};
}
