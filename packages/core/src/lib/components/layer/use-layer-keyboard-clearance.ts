// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file use-layer-keyboard-clearance.ts
 * @output Exports `keyboardLiftStyle`, `keyboardClearanceCap`,
 *   `LAYER_ANCHORED_ATTRIBUTE`, `LAYER_KEYBOARD_CAP_PROPERTY`,
 *   `LAYER_KEYBOARD_OVERFLOW_PROPERTY`, `LAYER_KEYBOARD_INSET_PROPERTY` and
 *   `LAYER_KEYBOARD_CLEARANCE_PX`
 * @position Layer runtime constants & lift helper, ported from Astryx's
 *   `Layer/useLayerKeyboardClearance.ts`.
 */

import { LAYER_LIFT_PROPERTY } from './layer-slide-rules.js';

export {
	keyboardClearanceCap,
	LAYER_ANCHORED_ATTRIBUTE,
	LAYER_KEYBOARD_CLEARANCE_PX
} from './layer-keyboard-clearance.js';

export const LAYER_KEYBOARD_CAP_PROPERTY = '--_layer-keyboard-max-block-size';
export const LAYER_KEYBOARD_OVERFLOW_PROPERTY = '--_layer-keyboard-overflow';
export const LAYER_KEYBOARD_INSET_PROPERTY = '--_layer-keyboard-inset-block-end';

export function keyboardLiftStyle(lift: number | null): Record<string, string> | null {
	return lift == null ? null : { [LAYER_LIFT_PROPERTY]: `${lift}px` };
}
