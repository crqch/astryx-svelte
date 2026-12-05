// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file outside-press.svelte.ts
 * @input Pointer presses on a document and on the shadow roots around a
 *   given root; with closesOnPan or onPan, pan moves from core's input stream
 * @output watchOutsidePress, and useOutsidePress, one watch per component.
 *   noteOutsideDismissal and outsideDismissalCount keep a per-document count
 *   of layers that an outside press or focus move closed. The inside tests
 *   are isPressInsideOwnedLayer and isFocusInsideOwnedLayer
 * @position Internal to Layer: the outside-press dismissal for a manual
 *   popover whose owner decides what counts as inside. Not exported.
 *
 * Ported from Astryx's `Layer/outsidePress.ts`.
 */

import { UIKIT_PAN } from '../../motion/uikit/gestures.js';
import { parentAcrossShadow, shadowHostOf, shadowRootsOutward } from '../../utils/flat-tree.js';
import { subscribeInput } from '../../utils/input-stream.js';
import { isElement, isNode } from '../../utils/node-type.js';
import { parseTouchAction } from '../../utils/scroll-view.js';
import { sharedWeakMap } from '../../utils/shared-realm.js';

function touchActionAllowsPan(element: Element, axis: 'x' | 'y'): boolean {
	const view = element.ownerDocument.defaultView;
	if (view == null) {
		return false;
	}
	for (let node: Node | null = element; node != null; node = parentAcrossShadow(node)) {
		if (
			isElement(node) &&
			!parseTouchAction(view.getComputedStyle(node).touchAction || 'auto')[axis]
		) {
			return false;
		}
	}
	return true;
}

export interface OutsidePressOptions {
	/** The pointer types the watch follows; every type when omitted. */
	readonly pointerTypes?: ReadonlyArray<string>;
	/**
	 * A press outside also closes the layer as it begins to pan, or when the
	 * browser takes it. While one press outside is followed, other pointers are
	 * ignored. A new primary pointer starts a new press.
	 */
	readonly closesOnPan?: boolean;
	/**
	 * Called as a press outside begins a pan that the browser could take as a
	 * scroll: `touch-action` from the press's target up leaves the pan's axis
	 * to the browser.
	 */
	readonly onPan?: () => void;
	/**
	 * Called as each press the watch follows begins, with whether it is
	 * inside. The watch then judges no lift.
	 */
	readonly onPress?: (isInside: boolean) => void;
	/** The shadow root the layer renders in. */
	readonly root?: Node | null;
}

const outsideDismissals = sharedWeakMap<Document, number>(
	'layer/outside-press/outside-dismissals',
	1
);

/** Records that a layer in `doc` is closing because a press or focus went outside it. */
export function noteOutsideDismissal(doc: Document): void {
	outsideDismissals.set(doc, (outsideDismissals.get(doc) ?? 0) + 1);
}

/** How many layers an outside press has closed in `doc` so far. */
export function outsideDismissalCount(doc: Document): number {
	return outsideDismissals.get(doc) ?? 0;
}

/**
 * Watch the owner's document for a press outside, until the returned function
 * is called.
 */
export function watchOutsidePress(
	owner: Element,
	isInside: (path: ReadonlyArray<EventTarget>) => boolean,
	onOutside: () => void,
	{ pointerTypes, closesOnPan = false, onPan, onPress, root = null }: OutsidePressOptions = {}
): () => void {
	const doc = owner.ownerDocument;
	const reportPan = closesOnPan ? undefined : onPan;
	const followsPans = closesOnPan || reportPan != null;
	const shadows = root == null ? [] : shadowRootsOutward(root);
	let startedOutside = false;
	let panStart: { id: number; x: number; y: number } | null = null;
	const follows = (event: PointerEvent) =>
		pointerTypes == null || pointerTypes.includes(event.pointerType);
	const close = () => {
		startedOutside = false;
		panStart = null;
		noteOutsideDismissal(doc);
		onOutside();
	};

	const handleDown = (event: PointerEvent) => {
		if (!follows(event)) {
			return;
		}
		if (closesOnPan && panStart != null && panStart.id !== event.pointerId && !event.isPrimary) {
			return;
		}
		startedOutside = !isInside(event.composedPath());
		onPress?.(!startedOutside);
		if (followsPans) {
			panStart = startedOutside
				? { id: event.pointerId, x: event.clientX, y: event.clientY }
				: null;
		}
	};
	const handleMove = (event: PointerEvent) => {
		if (
			panStart?.id === event.pointerId &&
			Math.max(Math.abs(event.clientX - panStart.x), Math.abs(event.clientY - panStart.y)) >=
				UIKIT_PAN.hysteresis.value
		) {
			if (reportPan != null) {
				const axis =
					Math.abs(event.clientX - panStart.x) >= Math.abs(event.clientY - panStart.y) ? 'x' : 'y';
				const target = event.composedPath()[0];
				startedOutside = false;
				panStart = null;
				if (isElement(target) && touchActionAllowsPan(target, axis)) {
					reportPan();
				}
				return;
			}
			close();
		}
	};
	const judgeUp = (event: PointerEvent) => {
		if (
			reportPan != null ||
			onPress != null ||
			!follows(event) ||
			(closesOnPan && panStart?.id !== event.pointerId)
		) {
			return;
		}
		const wasOutside = startedOutside;
		startedOutside = false;
		panStart = null;
		if (wasOutside && !isInside(event.composedPath())) {
			noteOutsideDismissal(doc);
			onOutside();
		}
	};

	let judgedLift: Event | null = null;
	const judgeUpUnlessBelow = (hostBelow: Element | null) => (event: PointerEvent) => {
		if (event === judgedLift || (hostBelow != null && event.composedPath().includes(hostBelow))) {
			return;
		}
		judgedLift = event;
		judgeUp(event);
	};
	const handleUp = judgeUpUnlessBelow(shadows.at(-1)?.host ?? null);
	const liftJudges = shadows.map(({ root: shadow, host }, index) => ({
		shadow,
		host,
		handleRootUp: judgeUpUnlessBelow(index === 0 ? null : shadows[index - 1].host) as EventListener,
		handleHostUp: judgeUpUnlessBelow(null) as EventListener
	}));
	const handleCancel = (event: PointerEvent) => {
		if (!follows(event)) {
			return;
		}
		if (closesOnPan && panStart?.id === event.pointerId) {
			close();
		} else if (!closesOnPan) {
			startedOutside = false;
			panStart = null;
		}
	};

	const judges: EventTarget[] = [doc, ...shadows.map(({ root: shadow }) => shadow)];
	for (const target of judges) {
		target.addEventListener('pointerdown', handleDown as EventListener, true);
	}
	const view = doc.defaultView;
	const stopMoves =
		followsPans && view != null ? subscribeInput(view, 'pointermove', handleMove) : null;
	doc.addEventListener('pointerup', handleUp, true);
	for (const { shadow, host, handleRootUp, handleHostUp } of liftJudges) {
		shadow.addEventListener('pointerup', handleRootUp, true);
		host.addEventListener('pointerup', handleHostUp);
	}
	doc.addEventListener('pointercancel', handleCancel, true);
	return () => {
		for (const target of judges) {
			target.removeEventListener('pointerdown', handleDown as EventListener, true);
		}
		stopMoves?.();
		doc.removeEventListener('pointerup', handleUp, true);
		for (const { shadow, host, handleRootUp, handleHostUp } of liftJudges) {
			shadow.removeEventListener('pointerup', handleRootUp, true);
			host.removeEventListener('pointerup', handleHostUp);
		}
		doc.removeEventListener('pointercancel', handleCancel, true);
	};
}

export interface OutsidePressWatch {
	/** Start watching, replacing any watch already running. */
	start: (
		owner: Element,
		isInside: (path: ReadonlyArray<EventTarget>) => boolean,
		onOutside: () => void,
		options?: OutsidePressOptions
	) => void;
	/** Stop watching; does nothing when no watch is running. */
	stop: () => void;
}

/**
 * One outside-press watch for a component: it calls `start` when its layer
 * shows and `stop` when it hides, and stops listeners on unmount.
 */
export function useOutsidePress(): OutsidePressWatch {
	let stopWatch: (() => void) | null = null;
	const stop = () => {
		stopWatch?.();
		stopWatch = null;
	};
	const start: OutsidePressWatch['start'] = (owner, isInside, onOutside, options) => {
		stopWatch?.();
		stopWatch = watchOutsidePress(owner, isInside, onOutside, options);
	};
	$effect(() => stop);
	return { start, stop };
}

function isWithinLayer(node: Node, layerId: string): boolean {
	for (
		let current: Node | null = node;
		current != null;
		current = current.parentNode ?? shadowHostOf(current)
	) {
		if (isElement(current) && current.id === layerId) {
			return true;
		}
	}
	return false;
}

/**
 * Whether a press with this composed path is on a text field or in the
 * field's own layer, which may be hosted outside the field.
 */
export function isPressInsideOwnedLayer(
	path: ReadonlyArray<EventTarget>,
	field: Element,
	layerId: string
): boolean {
	return path.some(
		(target) =>
			target === field ||
			(layerId !== '' && isNode(target) && isElement(target) && target.id === layerId)
	);
}

/**
 * Whether focus moving to `next` stays with a text field's own layer: on the
 * field, or in the layer, which may be hosted outside the field or inside a
 * shadow root.
 */
export function isFocusInsideOwnedLayer(
	next: EventTarget | null,
	field: Element | null | undefined,
	layerId: string
): boolean {
	return isNode(next) && (field?.contains(next) === true || isWithinLayer(next, layerId));
}
