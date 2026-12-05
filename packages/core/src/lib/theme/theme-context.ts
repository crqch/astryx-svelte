import { Context } from '../internal/context.js';
import type { DefinedTheme } from './define-theme.js';
import type { ThemeMode } from './types.js';

/**
 * The value `<Theme>` publishes — the theme object plus the `mode` prop it was
 * given, unresolved (`'system'` stays `'system'`; resolving it is the reader's
 * job, because that needs a media query).
 *
 * `@internal` upstream, but published all the same: `theme/index.ts` re-exports
 * both `ThemeContext` and `ThemeContextValue`, so ours does too.
 */
export interface ThemeContextValue {
	/** The defined theme object. */
	theme: DefinedTheme;
	/** The colour mode prop passed to `<Theme>`. */
	mode: ThemeMode;
}

/**
 * Context for the nearest `<Theme>`. Absent means no provider above this
 * component, which is upstream's `createContext(null)` default and the branch
 * `useThemeMode` falls through to `<html data-theme>` on.
 *
 * A getter, per the port's context convention: `mode` changes when a consumer
 * flips the toggle, and a stored value would freeze at the mount-time one.
 */
export const ThemeContext = new Context<() => ThemeContextValue>('astryx.theme');

export function setThemeContext(get: () => ThemeContextValue): void {
	ThemeContext.set(get);
}

/** Returns a getter, or null when there is no `<Theme>` ancestor. */
export function useThemeContext(): (() => ThemeContextValue) | null {
	return ThemeContext.getOr(null);
}

/**
 * The nearest `<Theme>`'s mode. It is also set when no theme applies there and
 * `ThemeContext` is null. `themeless` is true when no theme applies anywhere
 * up to the page's root `<Theme>`, so `<html>` names no theme and nothing
 * below needs to watch it.
 *
 * @internal Not exported from the theme barrel.
 */
export interface ThemeModeValue {
	mode: ThemeMode;
	themeless: boolean;
}

const ThemeModeContext = new Context<() => ThemeModeValue>('astryx.theme-mode');

export function setThemeModeContext(get: () => ThemeModeValue): void {
	ThemeModeContext.set(get);
}

export function useThemeModeContext(): (() => ThemeModeValue) | null {
	return ThemeModeContext.getOr(null);
}

/**
 * What a `system` mode follows here: the page root's scheme, or the OS
 * preference below a `<Theme>` that forces light or dark. `<Theme>` provides it.
 *
 * @internal Not exported from the theme barrel.
 */
const SystemSchemeContext = new Context<() => 'root' | 'preference'>('astryx.system-scheme');

export function setSystemSchemeContext(get: () => 'root' | 'preference'): void {
	SystemSchemeContext.set(get);
}

export function useSystemSchemeContext(): (() => 'root' | 'preference') | null {
	return SystemSchemeContext.getOr(null);
}

/**
 * Whether this `<Theme>` is nested inside another one. The root — and only the
 * root — syncs its attributes onto `<html>`.
 *
 * Upstream's counterpart is a second context defaulting to `false`; here the
 * presence of `ThemeContext` would almost serve, but not quite: it is set by
 * the same component during initialisation, and a component reads its *own*
 * context back after setting it. So nesting gets its own marker, read before
 * the set, exactly as upstream reads `ThemeNestingContext` before providing it.
 *
 * Module-private on both sides.
 */
const themeNestingContext = new Context<true>('astryx.theme-nesting');

export function isNestedTheme(): boolean {
	return themeNestingContext.getOr(false) === true;
}

export function markThemeNested(): void {
	themeNestingContext.set(true);
}
