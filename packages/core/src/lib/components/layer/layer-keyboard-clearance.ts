// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file layer-keyboard-clearance.ts
 * @input A layer's box, the layout viewport's height and the keyboard's cover
 * @output Exports `LAYER_KEYBOARD_CLEARANCE_PX`, `LAYER_ANCHORED_ATTRIBUTE` and
 *   `keyboardClearanceCap`
 * @position Layer runtime: the software keyboard cap's numbers, with no DOM
 *
 * Ported from Astryx's `Layer/layerKeyboardClearance.ts`.
 */

export const LAYER_KEYBOARD_CLEARANCE_PX = 10;

export const LAYER_ANCHORED_ATTRIBUTE = 'data-layer-anchored';

export function keyboardClearanceCap(
	box: { top: number; bottom: number },
	viewportHeight: number,
	inset: number
): number | null {
	if (inset <= 0) {
		return null;
	}
	const limit = viewportHeight - inset - LAYER_KEYBOARD_CLEARANCE_PX;
	if (box.bottom <= limit) {
		return null;
	}
	return Math.max(0, limit - box.top);
}
