// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file create-drag-to-snap-points.ts
 * @input An element and its snap points. From Core: the pan's options, a
 *   custom property to draw into, the parts a settle moves on the compositor,
 *   and a drag model
 * @output The public snap-point drag: `createDragToSnapPoints`, its options
 *   and handle. Also createSnapDrag and its types: the drag under it, with
 *   the options only Core passes. No package entry exports createSnapDrag.
 * @position Snap-point drag primitives.
 */

import type { PanGestureRecognizerOptions } from '../gestures/pan-gesture-recognizer.js';
import { createPan, type PanInput } from '../gestures/create-pan-gesture.js';
import {
	createMotionEngine,
	type Animator,
	type AnimatorOptions,
	type MotionHandle
} from '../motion/animator.js';
import { resolveMotion } from '../motion/resolve-motion.js';
import { resolveSnapPoint } from '../motion/resolve-snap-point.js';
import { solveSpring, toSpring, type SpringDescription } from '../motion/spring.js';
import { registerSpringsTable, springs } from '../motion/uikit/springs.js';
import { devWarn } from '../utils/dev-warning.js';
import {
	playCompositorSettle,
	type CompositorPart,
	type CompositorSettle
} from './compositor-settle.js';

/** The document timeline's clock, which the animator runs on. */
const now = (): number => performance.now();

/** Runs `callback` in the next animation frame (a timer without one). */
function requestFrame(callback: () => void): void {
	if (typeof requestAnimationFrame === 'function') {
		requestAnimationFrame(() => callback());
	} else {
		setTimeout(callback, 16);
	}
}

/**
 * The release speed, in px/s, above which a drag carries to the next snap
 * point: the flick speed measured for UIKit's sheet on iOS 26.2.
 */
export const DEFAULT_FLICK_THRESHOLD = 1008;

/** A drag in progress, along the axis, as a model reads it. */
export interface SnapDragMove {
	/** Where the element was drawn when the drag began (it was caught there). */
	start: number;
	/** Travel since the drag began, px: the pan's claim is not part of it. */
	translation: number;
	/** Travel since the touch began, px, the pan's claim included. */
	total: number;
	/** What drives the drag. */
	input: PanInput;
}

/** A release, along the axis, as a model reads it. */
export interface SnapDragRelease extends SnapDragMove {
	/** The release velocity, px/s (0 when the contact rested). */
	velocity: number;
}

/** Where a model draws the element during a drag. */
export interface SnapDragTarget {
	/** The offset along the axis. */
	offset: number;
	/**
	 * Follows on this spring from where the element is drawn, keeping its
	 * velocity; without one the element is set there, one for one.
	 */
	spring?: SpringDescription;
}

/** Where a model lands a release. */
export interface SnapDragLanding {
	/** The snap point the element settles on. */
	index: number;
	/**
	 * The settle's starting velocity along the axis, px/s; without one it
	 * starts from the velocity the element is drawn with.
	 */
	velocity?: number;
	/** The settle's spring; the settle spring without one. */
	spring?: SpringDescription;
}

/** A drag's model: where it draws the element and where a release lands. */
export interface SnapDragModel {
	begin?(drag: SnapDragMove): boolean;
	move?(drag: SnapDragMove): SnapDragTarget | null;
	release?(drag: SnapDragRelease): SnapDragLanding | null;
	cancel?(drag: SnapDragMove): SnapDragLanding | null;
}

/** Options of `createSnapDrag`. */
export interface SnapDragOptions {
	/** The axis the element moves along. */
	axis: 'x' | 'y';
	/**
	 * Offsets in px along `axis` from the element's resting position, sorted
	 * before use (`onSettle` and `settleTo` count in that order).
	 */
	snapPoints: ReadonlyArray<number>;
	/** A release faster than this, px/s, carries to the next point. Default 1008. */
	flickThreshold?: number;
	/** Called with the snap point's index once the element settles on it. */
	onSettle: (index: number) => void;
	/** The pan's own options: which pointers and scrolls start it, its claim, a begin gate. */
	pan?: Omit<PanGestureRecognizerOptions, 'direction'>;
	/**
	 * Draws an x drag into this custom property instead of `translate`, with
	 * an optional companion drawn from it in the same animation.
	 */
	customProperty?: AnimatorOptions['customProperty'];
	/**
	 * The parts a settle moves on the compositor, for an element drawn into
	 * `customProperty`.
	 */
	compositorParts?: () => ReadonlyArray<CompositorPart>;
	/** The drag's model; the public one without it. */
	model?: SnapDragModel;
}

/** How `settleTo` settles. */
export interface SettleOptions {
	/** Starting velocity, px/s; the one the element is drawn with without it. */
	velocity?: number;
	/** The spring; the settle spring without one. */
	spring?: SpringDescription;
	/** Whether a touch drag's release starts it (Reduce Motion cross-fades). */
	touchRelease?: boolean;
	onPass?: { offset: number; direction: 1 | -1; call: () => void };
	start?: 'next-frame';
}

/** What `createSnapDrag` returns. */
export interface SnapDrag {
	settleTo(index: number, options?: SettleOptions): MotionHandle | null;
	setSnapPoints(snapPoints: ReadonlyArray<number>): void;
	snapPoints(): ReadonlyArray<number>;
	readonly animator: Animator;
	position(): number;
	finishSettle(): void;
	destroy(): void;
}

function drawnAt(
	element: HTMLElement,
	customProperty: string | undefined
): { x: number; y: number } {
	if (customProperty != null) {
		const value = Number.parseFloat(element.style.getPropertyValue(customProperty));
		return { x: Number.isFinite(value) ? value : 0, y: 0 };
	}
	const [x = 0, y = 0] = element.style
		.getPropertyValue('translate')
		.trim()
		.split(/\s+/)
		.map((part) => Number.parseFloat(part))
		.map((value) => (Number.isFinite(value) ? value : 0));
	return { x, y };
}

function sortedSnapPoints(snapPoints: ReadonlyArray<number>): number[] {
	const usable = snapPoints.filter((point) => Number.isFinite(point));
	if (usable.length < snapPoints.length) {
		devWarn('createDragToSnapPoints', 'snapPoints must be numbers; the others are ignored.');
	}
	return usable.sort((a, b) => a - b);
}

/** Lets a drag move `element` along `axis` and settles it on its snap points. */
export function createSnapDrag(element: HTMLElement, options: SnapDragOptions): SnapDrag {
	const { axis, onSettle, model } = options;
	if (options.customProperty != null && axis !== 'x') {
		devWarn(
			'createSnapDrag',
			'customProperty draws the x axis only, so this y drag draws nothing.'
		);
	}
	const flickThreshold = options.flickThreshold ?? DEFAULT_FLICK_THRESHOLD;
	let points = sortedSnapPoints(options.snapPoints);
	const drawn = drawnAt(element, options.customProperty?.name);
	const animator = createMotionEngine(element, {
		initial: drawn,
		...(options.customProperty != null ? { customProperty: options.customProperty } : {})
	});
	let targetIndex =
		points.length === 0
			? 0
			: resolveSnapPoint({
					points,
					position: drawn[axis],
					velocity: 0,
					flickThreshold
				}).index;
	let turn = 0;
	let drag: {
		start: number;
		startIndex: number;
		input: PanInput;
		caught: boolean;
	} | null = null;
	let destroyed = false;
	let inFlight: {
		turn: number;
		options: SettleOptions;
		passed: boolean;
	} | null = null;

	let compositor: CompositorSettle | null = null;
	let finishCompositor: (() => void) | null = null;
	const position = (): number => compositor?.presented() ?? animator.get(axis);
	const holdCompositor = () => {
		if (compositor == null) {
			return;
		}
		const value = compositor.stop();
		compositor = null;
		finishCompositor = null;
		animator.set({ [axis]: value }, { promote: false });
	};

	const settle = (target: number, settleOptions: SettleOptions): MotionHandle | null => {
		registerSpringsTable();
		targetIndex = target;
		const mine = ++turn;
		const flight = { turn: mine, options: settleOptions, passed: false };
		inFlight = flight;
		const { velocity } = settleOptions;
		const spring = settleOptions.spring ?? springs.settle;
		const touchRelease = settleOptions.touchRelease === true;
		const { compositorParts } = options;
		if (compositorParts != null && animator.reducedMotion({ touchRelease }) === 'off') {
			const startVelocity =
				velocity != null && velocity !== 0
					? velocity
					: (compositor?.velocity() ?? animator.getVelocity(axis));
			const from = position();
			holdCompositor();
			const to = points[target];
			const curve = solveSpring(toSpring(resolveMotion(element, spring)), {
				from,
				to,
				velocity: startVelocity
			});
			const { onPass } = settleOptions;
			const play = () => {
				if (destroyed || mine !== turn) {
					return;
				}
				animator.stop();
				animator.set({ [axis]: to }, { promote: false });
				const finish = () => {
					compositor = null;
					finishCompositor = null;
					if (inFlight === flight) {
						inFlight = null;
					}
					if (mine === turn && !destroyed) {
						onSettle(targetIndex);
					}
				};
				compositor = playCompositorSettle({
					curve,
					parts: compositorParts(),
					requestFrame,
					...(onPass != null
						? {
								onPass: {
									...onPass,
									call: () => {
										flight.passed = true;
										onPass.call();
									}
								}
							}
						: {}),
					onFinish: finish
				});
				finishCompositor = finish;
			};
			if (settleOptions.start === 'next-frame') {
				requestFrame(play);
			} else {
				play();
			}
			return null;
		}
		holdCompositor();
		const handle = animator.animate(
			{ [axis]: points[target] },
			{
				spring,
				...(velocity != null && velocity !== 0 ? { velocity: { [axis]: velocity } } : {})
			},
			{
				touchRelease,
				...(settleOptions.start != null ? { start: settleOptions.start } : {})
			}
		);
		let finished = false;
		void handle.finished.then((arrived) => {
			finished = true;
			if (inFlight === flight) {
				inFlight = null;
			}
			if (arrived && mine === turn && !destroyed) {
				onSettle(targetIndex);
			}
		});
		const { onPass } = settleOptions;
		if (onPass != null && typeof requestAnimationFrame === 'function') {
			const { direction } = onPass;
			const check = (time: number) => {
				if (destroyed || mine !== turn) {
					return;
				}
				if ((animator.get(axis, time) - onPass.offset) * direction >= 0) {
					flight.passed = true;
					onPass.call();
					return;
				}
				if (!finished) {
					requestAnimationFrame(check);
				}
			};
			requestAnimationFrame(check);
		}
		return handle;
	};

	const land = (landing: SnapDragLanding | null, touchRelease: boolean) => {
		if (landing != null) {
			settle(landing.index, {
				velocity: landing.velocity,
				spring: landing.spring,
				touchRelease
			});
		}
	};

	const pan = createPan(element, {
		axis,
		recognizer: options.pan,
		onPan: ({ state, translation, totalTranslation, velocity, input }) => {
			if (destroyed || points.length === 0) {
				return;
			}
			const moved = {
				translation: translation[axis],
				total: totalTranslation[axis],
				input
			};
			if (state === 'began') {
				drag = {
					start: position(),
					startIndex: targetIndex,
					input,
					caught: false
				};
				if (model?.begin?.({ start: drag.start, ...moved }) === false) {
					drag = null;
					return;
				}
			}
			if (drag == null) {
				return;
			}
			const reading = { start: drag.start, ...moved, input: drag.input };
			if (state === 'began' || state === 'changed') {
				const target =
					model?.move != null ? model.move(reading) : { offset: drag.start + moved.translation };
				if (target == null) {
					return;
				}
				if (!drag.caught) {
					drag.caught = true;
					turn += 1;
					holdCompositor();
				}
				if (target.spring == null) {
					animator.set({ [axis]: target.offset });
				} else {
					registerSpringsTable();
					void animator.animate(
						{ [axis]: target.offset },
						{ spring: target.spring },
						{ at: now() }
					);
				}
				return;
			}
			const { startIndex, start } = drag;
			drag = null;
			const touchRelease = reading.input === 'touch';
			if (state === 'cancelled') {
				if (model?.cancel != null) {
					land(model.cancel(reading), touchRelease);
				} else {
					settle(startIndex, { velocity: 0, touchRelease });
				}
				return;
			}
			const release = velocity[axis];
			if (model?.release != null) {
				land(model.release({ ...reading, velocity: release }), touchRelease);
				return;
			}
			const { index: target } = resolveSnapPoint({
				points,
				position: position(),
				velocity: release,
				flickThreshold,
				start
			});
			settle(target, { velocity: release, touchRelease });
		}
	});

	return {
		settleTo(target, settleOptions = {}) {
			if (destroyed) {
				return null;
			}
			if (!Number.isInteger(target) || target < 0 || target >= points.length) {
				devWarn(
					'createDragToSnapPoints',
					`settleTo(${target}) is outside the ${points.length} snap points, so it does nothing.`
				);
				return null;
			}
			drag = null;
			return settle(target, { velocity: 0, ...settleOptions });
		},
		setSnapPoints(snapPoints) {
			if (destroyed) {
				return;
			}
			const flight = (drag == null || !drag.caught) && inFlight?.turn === turn ? inFlight : null;
			const heading = flight == null ? null : points[targetIndex];
			const startPoint = drag == null ? null : points[drag.startIndex];
			points = sortedSnapPoints(snapPoints);
			if (points.length === 0) {
				turn += 1;
				drag = null;
				holdCompositor();
				animator.stop();
				targetIndex = 0;
				return;
			}
			const nearest = (pos: number) =>
				resolveSnapPoint({ points, position: pos, velocity: 0, flickThreshold }).index;
			if (flight != null && heading != null) {
				const { onPass, ...rest } = flight.options;
				settle(nearest(heading), {
					...rest,
					...(flight.passed ? {} : { onPass }),
					velocity: 0
				});
				if (drag != null) {
					drag.startIndex = nearest(startPoint ?? drag.start);
				}
				return;
			}
			targetIndex = nearest(startPoint ?? position());
			if (drag != null) {
				drag.startIndex = targetIndex;
			}
		},
		snapPoints() {
			return points;
		},
		animator,
		position,
		finishSettle() {
			const finish = finishCompositor;
			if (compositor == null || finish == null) {
				return;
			}
			compositor.stop();
			finish();
		},
		destroy() {
			if (destroyed) {
				return;
			}
			destroyed = true;
			pan.destroy();
			holdCompositor();
			animator.stop();
			animator.dispose();
		}
	};
}

/** Options of `createDragToSnapPoints`. */
export interface DragToSnapPointsOptions {
	axis: 'x' | 'y';
	snapPoints: ReadonlyArray<number>;
	flickThreshold?: number;
	onSettle: (index: number) => void;
}

/** What `createDragToSnapPoints` returns. */
export interface DragToSnapPoints {
	settleTo(index: number): void;
	destroy(): void;
}

/**
 * Lets a drag move `element` along `axis` and settles it on `snapPoints` at
 * the release, then calls `onSettle(index)`.
 */
export function createDragToSnapPoints(
	element: HTMLElement,
	options: DragToSnapPointsOptions
): DragToSnapPoints {
	const { axis, flickThreshold, onSettle } = options;
	if (options.snapPoints.filter((point) => Number.isFinite(point)).length === 0) {
		devWarn('createDragToSnapPoints', 'snapPoints is empty, so the drag does nothing.');
		return { settleTo() {}, destroy() {} };
	}
	const snap = createSnapDrag(element, {
		axis,
		snapPoints: options.snapPoints,
		...(flickThreshold != null ? { flickThreshold } : {}),
		onSettle
	});
	return {
		settleTo(index) {
			snap.settleTo(index);
		},
		destroy() {
			snap.destroy();
		}
	};
}
