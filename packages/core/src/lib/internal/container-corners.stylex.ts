// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file container-corners.stylex.ts
 * @input Uses @stylexjs/stylex
 * @output containerCornerStyles: the corner publication rounded padding
 *   publishers share, and the corner reading of a host's radius
 * @position Layout utility beside container().
 *
 * Ported from Astryx's `Layout/containerCorners.stylex.ts`.
 */

import * as stylex from '@stylexjs/stylex';

/**
 * Corner publication for a rounded padding publisher (Card, Dialog).
 */
export const containerCornerStyles = stylex.create({
	fromHostRadius: {
		'--_container-corner-start-start': {
			default:
				'var(--_container-host-radius-start-start, var(--_container-host-radius-top-left, var(--_container-host-radius)))',
			':dir(rtl)':
				'var(--_container-host-radius-start-start, var(--_container-host-radius-top-right, var(--_container-host-radius)))'
		},
		'--_container-corner-start-end': {
			default:
				'var(--_container-host-radius-start-end, var(--_container-host-radius-top-right, var(--_container-host-radius)))',
			':dir(rtl)':
				'var(--_container-host-radius-start-end, var(--_container-host-radius-top-left, var(--_container-host-radius)))'
		},
		'--_container-corner-end-start': {
			default:
				'var(--_container-host-radius-end-start, var(--_container-host-radius-bottom-left, var(--_container-host-radius)))',
			':dir(rtl)':
				'var(--_container-host-radius-end-start, var(--_container-host-radius-bottom-right, var(--_container-host-radius)))'
		},
		'--_container-corner-end-end': {
			default:
				'var(--_container-host-radius-end-end, var(--_container-host-radius-bottom-right, var(--_container-host-radius)))',
			':dir(rtl)':
				'var(--_container-host-radius-end-end, var(--_container-host-radius-bottom-left, var(--_container-host-radius)))'
		}
	},
	publish: {
		'--container-corner-start-start': {
			default: '0px',
			':has(> [data-container-corner]:first-child)': {
				default: 'var(--_container-corner-start-start, 0px)',
				':has(> * [data-container-corner])': '0px'
			}
		},
		'--container-corner-start-end': {
			default: '0px',
			':has(> [data-container-corner]:first-child)': {
				default: 'var(--_container-corner-start-end, 0px)',
				':has(> * [data-container-corner])': '0px'
			}
		},
		'--container-corner-end-start': {
			default: '0px',
			':has(> [data-container-corner]:last-child)': {
				default: 'var(--_container-corner-end-start, 0px)',
				':has(> * [data-container-corner])': '0px'
			}
		},
		'--container-corner-end-end': {
			default: '0px',
			':has(> [data-container-corner]:last-child)': {
				default: 'var(--_container-corner-end-end, 0px)',
				':has(> * [data-container-corner])': '0px'
			}
		}
	}
});
