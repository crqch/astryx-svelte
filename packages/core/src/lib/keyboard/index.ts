// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file index.ts
 * @input keyboard-height.ts, keyboard-layout-guide.ts, keyboard-model.ts,
 *   ride-keyboard.ts and use-mobile-keyboard.svelte.ts
 * @output Re-exports the on-screen keyboard module, the keyboard layout
 *   guide and rideKeyboard, with their types
 * @position Entry of the keyboard module. It is internal to core, and the
 *   package entry point exports nothing here.
 */

export {
	findTextEntryControl,
	getKeyboardHeight,
	isKeyboardMeasurable,
	isTextEntryControl,
	measureKeyboardHeight,
	refuseFocusReveal,
	subscribeKeyboardHeight,
	watchRevealPan,
	type KeyboardHeightEvent,
	type RefuseFocusRevealOptions,
	type RevealPanWatch,
	type WatchRevealPanOptions
} from './keyboard-height.js';
export {
	bringsUpKeyboard,
	getKeyboardLayoutGuide,
	keyboardProfileOf,
	type KeyboardLayoutGuide
} from './keyboard-layout-guide.js';
export { rideKeyboard, type RideOptions } from './ride-keyboard.js';
export {
	useMobileKeyboard,
	type MobileKeyboard,
	type MobileKeyboardOptions
} from './use-mobile-keyboard.svelte.js';
export {
	createKeyboardModel,
	type KeyboardCurve,
	type KeyboardModel,
	type KeyboardProfile,
	type KeyboardTransition,
	type KeyboardTransitionKind
} from './keyboard-model.js';
