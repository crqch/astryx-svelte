// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file scroll-edge-fade.svelte.ts
 * @input The inline axis state that useScrollableArea publishes
 * @output StyleX styles that fade each inline edge with hidden content
 * @position Shared scroll-edge presenter for useScrollableArea adopters
 */

import type { StyleArg } from '../internal/sx.js';
import type { ScrollAxisState } from './use-scrollable-area.svelte.js';
import {
	scrollEdgeFadeHidden,
	scrollEdgeFadeNative,
	scrollEdgeFadeOff
} from './scroll-edge-fade.stylex.js';

export { scrollEdgeFadeOff };
export type { ScrollAxisState };

/** Whether the viewport shows the platform scrollbar or hides it. */
export type ScrollEdgeFadeScrollbar = 'native' | 'hidden';

/**
 * Styles that fade each inline edge of a scroll viewport that hides content.
 * A viewport whose inline axis does not scroll gets no style, so its paint
 * does not change. With its native scrollbar, a viewport fades only under a
 * coarse primary pointer, where the scrollbar overlays the content.
 */
export function scrollEdgeFadeStyles(
	inline: ScrollAxisState,
	scrollbar: ScrollEdgeFadeScrollbar = 'native'
): StyleArg {
	if (!inline.isScrollable || (inline.atStart && inline.atEnd)) {
		return null;
	}
	const set = scrollbar === 'hidden' ? scrollEdgeFadeHidden : scrollEdgeFadeNative;
	if (inline.atStart) {
		return set.end;
	}
	return inline.atEnd ? set.start : set.both;
}
