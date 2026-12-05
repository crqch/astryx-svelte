// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file container-block-bleed.stylex.ts
 * @input Uses @stylexjs/stylex
 * @output containerBlockBleedStyles: the block-edge bleed publication that
 *   padding publishers share
 * @position Layout utility beside container() and containerCornerStyles.
 */

import * as stylex from '@stylexjs/stylex';

/**
 * Block-edge bleed publication for a padding publisher. Apply it on the
 * element that sets `--container-padding-block-*`.
 */
export const containerBlockBleedStyles = stylex.create({
	publish: {
		'--_container-bleed-block-start': {
			default: '0px',
			':has(> [data-container-corner]:first-child)': {
				default: 'var(--container-padding-block-start, 0px)',
				':has(> * [data-container-corner])': '0px'
			}
		},
		'--_container-bleed-block-end': {
			default: '0px',
			':has(> [data-container-corner]:last-child)': {
				default: 'var(--container-padding-block-end, 0px)',
				':has(> * [data-container-corner])': '0px'
			}
		}
	}
});
