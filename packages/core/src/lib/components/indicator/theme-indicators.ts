// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file theme-indicators.ts
 * @input A theme, or a registered theme's name
 * @output Exports IndicatorRegistrySource and getThemeIndicators: the
 *   indicators a theme supplies, without the built-ins
 * @position The one theme lookup for indicators.
 */

import type { DefinedTheme } from '../../theme/define-theme.js';
import { getRegisteredTheme } from '../../theme/theme-registry.js';
import type { IndicatorRegistry } from './types.js';

export type IndicatorRegistrySource = DefinedTheme | string | null | undefined;

/** The indicators a theme supplies, or null when it supplies none. */
export function getThemeIndicators(source: IndicatorRegistrySource): IndicatorRegistry | null {
	if (source == null) {
		return null;
	}
	const theme = typeof source === 'string' ? getRegisteredTheme(source) : source;
	return theme?.indicators ?? null;
}
