// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file scroll-edge-fade.stylex.ts
 * @input The spacing token
 * @output StyleX styles for scrollEdgeFadeStyles and scrollEdgeFadeOff
 * @position Styles for hooks/scroll-edge-fade.svelte.ts
 */

import * as stylex from '@stylexjs/stylex';
import { spacingVars } from '../styles/tokens.stylex.js';

const INSET = 'var(--_scroll-fade-inset, 0px)';
const FADED = `calc(${INSET} + var(--_scroll-fade-length, ${spacingVars['--spacing-8']}))`;

const STOPS =
	'transparent var(--_scroll-fade-start-0), black var(--_scroll-fade-start-1), black calc(100% - var(--_scroll-fade-end-1)), transparent calc(100% - var(--_scroll-fade-end-0))';

const FADE = {
	default: `linear-gradient(to right, ${STOPS})`,
	':dir(rtl)': {
		default: `linear-gradient(to left, ${STOPS})`,
		':focus-visible': 'none',
		'@media (forced-colors: active)': 'none'
	},
	':focus-visible': 'none',
	'@media (forced-colors: active)': 'none'
} as const;

const TOUCH = '@media (pointer: coarse)';

const NATIVE = {
	maskImage: { default: null, [TOUCH]: FADE },
	scrollPaddingInline: { default: null, [TOUCH]: FADED }
} as const;

const HIDDEN = {
	maskImage: FADE,
	scrollPaddingInline: FADED
} as const;

const START = {
	'--_scroll-fade-start-0': INSET,
	'--_scroll-fade-start-1': FADED,
	'--_scroll-fade-end-0': '0px',
	'--_scroll-fade-end-1': '0px'
} as const;
const END = {
	'--_scroll-fade-start-0': '0px',
	'--_scroll-fade-start-1': '0px',
	'--_scroll-fade-end-0': INSET,
	'--_scroll-fade-end-1': FADED
} as const;
const BOTH = {
	'--_scroll-fade-start-0': INSET,
	'--_scroll-fade-start-1': FADED,
	'--_scroll-fade-end-0': INSET,
	'--_scroll-fade-end-1': FADED
} as const;

export const scrollEdgeFadeNative = stylex.create({
	start: { ...NATIVE, ...START },
	end: { ...NATIVE, ...END },
	both: { ...NATIVE, ...BOTH }
});

export const scrollEdgeFadeHidden = stylex.create({
	start: { ...HIDDEN, ...START },
	end: { ...HIDDEN, ...END },
	both: { ...HIDDEN, ...BOTH }
});

/** Turns off the fade on one inline edge that marks its overflow another way. */
export const scrollEdgeFadeOff = stylex.create({
	start: {
		'--_scroll-fade-start-0': '0px',
		'--_scroll-fade-start-1': '0px'
	},
	end: {
		'--_scroll-fade-end-0': '0px',
		'--_scroll-fade-end-1': '0px'
	}
});
