// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file use-theme-indicator.svelte.ts
 * @input Indicator name
 * @output Exports useThemeIndicator: the active theme's own indicator for a
 *   name, or undefined
 * @position Client hook for a host that draws its own picture unless the
 *   theme supplies one (Spinner, TreeList).
 */

import { useThemeContext } from '../../theme/theme-context.js';
import { useThemeName } from '../../theme/use-theme.svelte.js';
import { getThemeIndicators } from './theme-indicators.js';
import type { IndicatorComponent, IndicatorMap, IndicatorName } from './types.js';

export function useThemeIndicator<N extends IndicatorName>(
	name: N
): {
	readonly current: IndicatorComponent<IndicatorMap[N]> | undefined;
} {
	const themeContext = useThemeContext();
	const themeName = useThemeName();

	return {
		get current(): IndicatorComponent<IndicatorMap[N]> | undefined {
			return getThemeIndicators(themeContext?.().theme ?? themeName.current)?.[name];
		}
	};
}
