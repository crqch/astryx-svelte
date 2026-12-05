// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file use-alert-motion.svelte.ts
 * @input Whether the alert is open, whether it runs the touch motion, the
 *   motion animator, the theme's timing tokens and the layer runtime's input
 *   hold (`layer/input-hold.ts`)
 * @output Exports useAlertMotion and AlertMotion: when the Dialog is presented
 *   (it stays open while the alert leaves), and the attachment that puts the
 *   animators and the input hold on the dialog
 * @position Internal hook of AlertDialog: the touch presentation's motion
 *
 * Ported from Astryx's `AlertDialog/useAlertMotion.ts`.
 */

import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import {
	createMotionEngine,
	type Animator,
	type MotionCurve,
	type MotionHandle
} from '../../motion/animator.js';
import { mapProgress, mapRange } from '../../motion/progress.js';
import { readThemeTimingOrInstant, type ThemeTimingTokens } from '../../motion/theme-timing.js';
import { holdInput } from '../layer/input-hold.js';

/**
 * The presentation plays the theme's entrance easing over its duration step
 * for UIKit's measured 404 ms alert present. A tap opens an alert, and a tap
 * has no velocity, so no spring plays.
 */
const ALERT_ENTRANCE_TOKENS: ThemeTimingTokens = {
	duration: '--duration-medium-max',
	easing: '--ease-entrance'
};

/** The dismissal plays the exit duration and easing that every overlay shares. */
const ALERT_EXIT_TOKENS: ThemeTimingTokens = {
	duration: '--duration-exit',
	easing: '--ease-exit'
};

/** iOS's alert starts at 1.2 times its size. */
const PRESENT_SCALE_FROM = 1.2;

/** A dialog that misses its exit's end still closes this long after it. */
const EXIT_BACKSTOP_MS = 100;

/**
 * The 1.2 start, never wider than the viewport: a wide alert would otherwise
 * start past the screen's edges. One layout read, as the alert opens.
 */
function presentScaleFrom(element: HTMLElement | null): number {
	const width = element?.offsetWidth ?? 0;
	const viewport = element?.ownerDocument.documentElement.clientWidth ?? 0;
	return width > 0 && viewport > 0
		? Math.max(1, Math.min(PRESENT_SCALE_FROM, viewport / width))
		: PRESENT_SCALE_FROM;
}

function between(progress: MotionCurve, from: number, to: number): MotionCurve {
	// Unclamped, so an easing that overshoots carries the value with it.
	return mapProgress(progress, mapRange([0, 1], [from, to], { clamp: false }));
}

function fadeFromHere(
	panel: Animator,
	backdrop: Animator,
	opacity: number,
	progress: MotionCurve
): MotionHandle {
	backdrop.play({ opacity: between(progress, backdrop.get('opacity'), opacity) });
	return panel.play({
		opacity: between(progress, panel.get('opacity'), opacity)
	});
}

function present(
	panel: Animator,
	backdrop: Animator,
	scaleFrom: number,
	progress: MotionCurve
): MotionHandle {
	const handle = panel.play({
		opacity: between(progress, 0, 1),
		scale: between(progress, scaleFrom, 1)
	});
	backdrop.play({ opacity: between(progress, 0, 1) });
	return handle;
}

type Status = 'hidden' | 'open' | 'leaving';

export interface AlertMotionOptions {
	/** The caller's open state. */
	isOpen: boolean;
	/** Run the touch motion (under a finger: a coarse primary pointer). */
	isEnabled: boolean;
}

export interface AlertMotion {
	/** Whether the Dialog is open: true while the alert is shown or leaving. */
	readonly isPresented: boolean;
	/** True while the motion drives the dialog (its theme entrance is off). */
	readonly isDriving: boolean;
	/** Attachment for the dialog element. */
	readonly attachDialog: Attachment<HTMLElement>;
}

export function useAlertMotion(options: () => AlertMotionOptions): AlertMotion {
	let isLeaving = $state(false);
	let lastIsOpen = untrack(() => options().isOpen);

	$effect.pre(() => {
		const isOpen = options().isOpen;
		const isEnabled = options().isEnabled;
		if (lastIsOpen !== isOpen) {
			lastIsOpen = isOpen;
			isLeaving = !isOpen && isEnabled;
		}
	});

	const isOpen = $derived(options().isOpen);
	const isEnabled = $derived(options().isEnabled);
	const isPresented = $derived(isOpen || isLeaving);

	const animators = {
		panel: createMotionEngine(null),
		backdrop: createMotionEngine(null, {
			pseudoElement: '::backdrop',
			base: { opacity: 1 }
		})
	};

	let elementEl = $state<HTMLElement | null>(null);
	const attachDialog: Attachment<HTMLElement> = (node) => {
		elementEl = node;
		const target = untrack(() => isEnabled) ? node : null;
		animators.panel.attach(target);
		animators.backdrop.attach(target);
		return () => {
			if (elementEl === node) {
				elementEl = null;
			}
			animators.panel.attach(null);
			animators.backdrop.attach(null);
		};
	};

	$effect.pre(() => {
		const enabled = isEnabled;
		const el = elementEl;
		const { panel, backdrop } = animators;
		if (enabled) {
			panel.attach(el);
			backdrop.attach(el);
			return;
		}
		if (panel.element != null) {
			panel.set({ opacity: 1, scale: 1 });
			backdrop.set({ opacity: 1 });
		}
		panel.attach(null);
		backdrop.attach(null);
	});

	let status: Status = 'hidden';
	let exitHandle: MotionHandle | null = null;
	let exitMs = 0;
	let releaseHold: (() => void) | null = null;
	let blurredByDismissal: HTMLElement | null = null;

	$effect(() => () => {
		releaseHold?.();
		releaseHold = null;
		status = 'hidden';
		exitHandle = null;
		blurredByDismissal = null;
		animators.panel.dispose();
		animators.backdrop.dispose();
	});

	$effect(() => {
		const enabled = isEnabled;
		const open = isOpen;
		const presented = isPresented;
		const element = elementEl;

		untrack(() => {
			const was = status;
			const now: Status = !presented ? 'hidden' : open ? 'open' : 'leaving';
			status = now;
			if (!enabled || was === now) {
				return;
			}
			const { panel, backdrop } = animators;
			const hold = (until: PromiseLike<unknown>, scope: 'viewport' | 'layer') => {
				releaseHold?.();
				releaseHold = element == null ? null : holdInput(element, { until, scope });
			};
			if (now === 'open' && was === 'hidden') {
				const scaleFrom = presentScaleFrom(element);
				panel.set({ opacity: 0, scale: scaleFrom });
				backdrop.set({ opacity: 0 });
				const handle = present(
					panel,
					backdrop,
					scaleFrom,
					readThemeTimingOrInstant(element, ALERT_ENTRANCE_TOKENS)
				);
				hold(handle.finished, 'viewport');
				return;
			}
			if (now === 'open' && was === 'leaving') {
				exitHandle = null;
				const handle = fadeFromHere(
					panel,
					backdrop,
					1,
					readThemeTimingOrInstant(element, ALERT_ENTRANCE_TOKENS)
				);
				hold(handle.finished, 'viewport');
				const blurred = blurredByDismissal;
				blurredByDismissal = null;
				const doc = element?.ownerDocument;
				if (
					blurred?.isConnected === true &&
					doc != null &&
					(doc.activeElement == null || doc.activeElement === doc.body)
				) {
					blurred.focus({ preventScroll: true });
				}
				return;
			}
			if (now === 'leaving') {
				const progress = readThemeTimingOrInstant(element, ALERT_EXIT_TOKENS);
				exitMs = progress.duration * 1000;
				const handle = fadeFromHere(panel, backdrop, 0, progress);
				const focused = element?.ownerDocument.activeElement;
				blurredByDismissal =
					focused instanceof HTMLElement &&
					focused !== element &&
					element?.contains(focused) === true
						? focused
						: null;
				hold(handle.finished, 'layer');
				exitHandle = handle;
				void handle.finished.then((isDone) => {
					if (isDone && exitHandle === handle) {
						exitHandle = null;
						isLeaving = false;
					}
				});
				return;
			}
			exitHandle = null;
			blurredByDismissal = null;
			releaseHold?.();
			releaseHold = null;
		});
	});

	$effect(() => {
		if (!isLeaving) {
			return;
		}
		const backstop = setTimeout(() => {
			exitHandle = null;
			isLeaving = false;
		}, exitMs + EXIT_BACKSTOP_MS);
		return () => clearTimeout(backstop);
	});

	return {
		get isPresented() {
			return isPresented;
		},
		get isDriving() {
			return isEnabled;
		},
		attachDialog
	};
}
