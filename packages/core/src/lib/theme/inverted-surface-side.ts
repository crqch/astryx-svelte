/**
 * @file theme/inverted-surface-side.ts
 * @input A theme's tokens resolved for each page mode
 * @output The media side each inverted surface (a toast's card) takes in each
 *   page mode, by the rule the painted surface is measured with
 * @position Read by Toast for its first paint and by the theme engine, which
 *   writes a dark-page copy of a side only for a theme whose surfaces take
 *   different sides in the two page modes. Must stay StyleX-free so plain-Node
 *   theme builds can load `generate-theme-rules.js`.
 */

import { pickInvertedSide } from '../hooks/media-side.js';
import { parseColor } from '../utils/color.js';
import { splitTopLevelComma } from './token-references.js';

/** The inverted surfaces whose fill the theme knows. */
export const INVERTED_SURFACE_TOKENS = [
	'--color-background-inverted',
	'--color-background-error-inverted'
] as const;

export type InvertedSurfaceToken = (typeof INVERTED_SURFACE_TOKENS)[number];

export type MediaSide = 'dark' | 'light';

/**
 * Core's colour defaults, mirrored from `styles/tokens.stylex.ts` without
 * importing `@stylexjs/stylex` (plain-Node theme builds load this module via
 * `generate-theme-rules.js`).
 * SYNC: packages/core/src/lib/styles/tokens.stylex.ts (colorDefaults)
 */
const CORE_COLOR_DEFAULTS: Record<string, string> = {
	'--color-accent': 'light-dark(#0064E0, #0171E3)',
	'--color-accent-muted': 'light-dark(#0082FB33, #0082FB3F)',
	'--color-on-accent': 'light-dark(#FFFFFF, #FFFFFF)',
	'--color-neutral': 'light-dark(rgba(5, 54, 89, 0.1), rgba(223, 226, 229, 0.2))',
	'--color-background-surface': 'light-dark(#FFFFFF, #1F1F22)',
	'--color-background-body': 'light-dark(#F1F4F7, #111112)',
	'--color-overlay': 'light-dark(#01122866, #11111299)',
	'--color-overlay-hover': 'light-dark(#0536590C, #FFFFFF0C)',
	'--color-overlay-pressed': 'light-dark(#05365919, #FFFFFF19)',
	'--color-background-muted': 'light-dark(#0536590C, #1111127F)',
	'--color-text-primary': 'light-dark(#0A1317, #DFE2E5)',
	'--color-text-secondary': 'light-dark(#445564, #B0B5BB)',
	'--color-text-disabled': 'light-dark(#A4B0BC, #6F747C)',
	'--color-text-accent': 'light-dark(#0064E0, #3E9EFB)',
	'--color-on-dark': 'light-dark(#FFFFFF, #FFFFFF)',
	'--color-on-light': 'light-dark(#000000, #000000)',
	'--color-icon-accent': 'light-dark(#0064E0, #2694FE)',
	'--color-icon-primary': 'light-dark(#0A1317, #DFE2E5)',
	'--color-icon-secondary': 'light-dark(#4E606F, #AAAFB5)',
	'--color-icon-disabled': 'light-dark(#A4B0BC, #6F747C)',
	'--color-background-card': 'light-dark(#FFFFFF, #1F1F22)',
	'--color-background-popover': 'light-dark(#FFFFFF, #28292C)',
	'--color-background-inverted': 'light-dark(#0A1317, #FFFFFF)',
	'--color-background-error-inverted': 'light-dark(#AA071E, #E3193B)',
	'--color-info': 'light-dark(#0064E0, #0064E0)',
	'--color-info-muted': 'light-dark(#0082FB33, #0082FB3F)',
	'--color-on-info': 'light-dark(#FFFFFF, #FFFFFF)',
	'--color-success': 'light-dark(#0D8626, #0D8626)',
	'--color-success-muted': 'light-dark(#0B991F33, #0B991F3F)',
	'--color-on-success': 'light-dark(#FFFFFF, #FFFFFF)',
	'--color-error': 'light-dark(#E3193B, #F5394F)',
	'--color-error-muted': 'light-dark(#E3193B33, #F5394F3F)',
	'--color-on-error': 'light-dark(#FFFFFF, #0A1317)',
	'--color-warning': 'light-dark(#E9AF08, #F2C00B)',
	'--color-warning-muted': 'light-dark(#E2A40033, #E2A4003F)',
	'--color-on-warning': 'light-dark(#0A1317, #0A1317)',
	'--color-text-info': 'var(--color-text-blue)',
	'--color-text-success': 'var(--color-text-green)',
	'--color-text-warning': 'var(--color-text-yellow)',
	'--color-text-error': 'var(--color-text-red)',
	'--color-icon-info': 'var(--color-text-info)',
	'--color-icon-success': 'var(--color-text-success)',
	'--color-icon-warning': 'var(--color-text-warning)',
	'--color-icon-error': 'var(--color-text-error)',
	'--color-border-info': 'var(--color-text-info)',
	'--color-border-success': 'var(--color-text-success)',
	'--color-border-warning': 'var(--color-text-warning)',
	'--color-border-error': 'var(--color-text-error)',
	'--color-on-info-muted': 'var(--color-text-blue)',
	'--color-on-success-muted': 'var(--color-text-green)',
	'--color-on-warning-muted': 'var(--color-text-yellow)',
	'--color-on-error-muted': 'var(--color-text-red)',
	'--color-border': 'light-dark(#05365919, #F2F4F619)',
	'--color-border-emphasized': 'light-dark(#CCD3DB, #494D53)',
	'--color-skeleton': 'light-dark(#CCD3DB, #5A5E66)',
	'--color-track': 'light-dark(#CCD3DB, #5A5E66)',
	'--color-shadow': 'light-dark(rgba(5, 54, 89, 0.1), rgba(0, 0, 0, 0.3))',
	'--color-tint-hover': 'light-dark(black, white)'
};

function resolveValue(
	tokens: Record<string, unknown>,
	raw: unknown,
	mode: MediaSide,
	seen: ReadonlySet<string>
): string | undefined {
	if (Array.isArray(raw)) {
		return resolveValue(tokens, raw[mode === 'light' ? 0 : 1], mode, seen);
	}
	if (typeof raw !== 'string') {
		return undefined;
	}
	const value = raw.trim();
	if (/^light-dark\(/i.test(value) && value.endsWith(')')) {
		const split = splitTopLevelComma(value.slice(value.indexOf('(') + 1, -1));
		if (split) {
			return resolveValue(tokens, mode === 'light' ? split[0] : split[1], mode, seen);
		}
	}
	const ref = /^var\(\s*(--[\w-]+)\s*(?:,(.*))?\)$/s.exec(value);
	if (ref) {
		const target = ref[1];
		if (!seen.has(target)) {
			const nextSeen = new Set([...seen, target]);
			const nextRaw = tokens[target] ?? CORE_COLOR_DEFAULTS[target];
			const resolved = resolveValue(tokens, nextRaw, mode, nextSeen);
			if (resolved !== undefined) {
				return resolved;
			}
		}
		return ref[2] ? resolveValue(tokens, ref[2], mode, seen) : undefined;
	}
	return value;
}

/** Tokens resolved for each mode, over Core's colour defaults. */
export function resolveModes(
	tokens: Record<string, unknown>
): Record<MediaSide, Record<string, string>> {
	const names = new Set([...Object.keys(CORE_COLOR_DEFAULTS), ...Object.keys(tokens)]);
	const at = (mode: MediaSide): Record<string, string> => {
		const out: Record<string, string> = {};
		for (const name of names) {
			const raw = tokens[name] ?? CORE_COLOR_DEFAULTS[name];
			const value = resolveValue(tokens, raw, mode, new Set([name]));
			if (value !== undefined) {
				out[name] = value;
			}
		}
		return out;
	};
	return { light: at('light'), dark: at('dark') };
}

/**
 * The side a surface's content takes in one page mode: the side whose content
 * color reads better on its fill. Null when the fill is see-through or a
 * color cannot be read.
 */
export function invertedSideIn(
	resolved: Record<string, string>,
	token: InvertedSurfaceToken
): MediaSide | null {
	const fill = parseColor(resolved[token] ?? '');
	if (fill === null || fill.a < 1) {
		return null;
	}
	const side = pickInvertedSide(
		fill,
		null,
		parseColor(resolved['--color-on-dark'] ?? ''),
		parseColor(resolved['--color-on-light'] ?? '')
	);
	return side === 'dark' || side === 'light' ? side : null;
}

/**
 * The sides a dark page needs beyond the light page's: for each inverted
 * surface whose dark-page side differs from its light-page side, the
 * dark-page side.
 */
export function darkPageSides(resolved: Record<MediaSide, Record<string, string>>): Set<MediaSide> {
	const sides = new Set<MediaSide>();
	for (const token of INVERTED_SURFACE_TOKENS) {
		const onLight = invertedSideIn(resolved.light, token);
		const onDark = invertedSideIn(resolved.dark, token);
		if (onLight !== null && onDark !== null && onLight !== onDark) {
			sides.add(onDark);
		}
	}
	return sides;
}
