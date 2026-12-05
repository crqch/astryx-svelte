// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file swipe-host.stylex.ts
 * @input Uses StyleX
 * @output Exports `swipeHostStyles`: the style a swipeable row's root takes
 * @position Shared by `create-swipe.ts`, which hands it to the row with the
 *   swipe actions. Also by `item.stylex.ts`'s deprecated `swipeActions` path,
 *   which applies it from the row's first render, as before.
 *
 * The root translates by the travel the gesture writes on it every frame (see
 * `use-swipe-action.svelte.ts`). `pan-y` lets the browser keep scrolling the
 * list while the row owns horizontal movement. `pinch-zoom` leaves a
 * two-finger pinch that starts on the row to the browser, so the page stays
 * zoomable (WCAG 1.4.4).
 *
 * Ported from Astryx's `Swipe/swipeHost.stylex.ts`.
 */

import * as stylex from '@stylexjs/stylex';

/** The travel the swipe writes on the row root, physical px (`use-swipe-action.svelte.ts`). */
const SWIPE_TRAVEL = 'var(--_item-swipe-travel, 0px)';

export const swipeHostStyles = stylex.create({
	root: {
		touchAction: 'pan-y pinch-zoom',
		transform: `translate3d(${SWIPE_TRAVEL}, 0, 0)`
	}
});
