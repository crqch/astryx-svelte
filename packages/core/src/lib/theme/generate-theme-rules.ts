import { NAMESPACE, cssVar, dataAttr, stableClassName } from '../internal/naming.js';
import { mediaDarkPageIs } from '../private-attributes/media-dark-page.js';
import { ROOT_SCHEME_UNNAMED, rootSchemeIs } from '../private-attributes/scheme.js';
import {
	LOGICAL_RADIUS_CORNERS,
	PHYSICAL_RADIUS_CORNERS,
	getDerivedVars
} from './derived-var-registry.js';
import { dataTokenDefaults } from './domain-tokens/data-tokens.js';
import { darkPageSides, resolveModes, type MediaSide } from './inverted-surface-side.js';
import { withoutUnsetComponents } from './merge-components.js';
import { parseStyleKey } from './parse-style-key.js';
import { splitTopLevelWhitespace } from './token-references.js';
import {
	resolveTokenValue,
	type ComponentOverrides,
	type DefinedTheme,
	type ResolvedAdaptationRule,
	type StyleBlock,
	type StyleOverrides,
	type TokenValue
} from './define-theme.js';

/**
 * Ported from Astryx's `src/theme/generateThemeRules.ts`.
 *
 * Emits a theme's CSS. Two properties of the output are load-bearing:
 *
 * 1. **`@scope`** to the theme's data attribute, bounded by the next
 *    `[data-astryx-theme]`, so nesting two themes doesn't bleed. Note this is
 *    the narrowest browser requirement in the whole system — `@scope` only
 *    reached Baseline in December 2025.
 * 2. **`@layer astryx-theme`**, which sits above the StyleX layers so a theme's
 *    component overrides beat component styles without specificity hacks.
 */

const THEME_ATTR = dataAttr('theme');
const THEME_SCOPE_TO = `[${THEME_ATTR}]`;
const THEME_LAYER = `${NAMESPACE}-theme`;
const THEME_MODE_ATTR = 'data-theme';
const MEDIA_ATTR = dataAttr('media');

/**
 * The touch press model (`utils/interaction-overlay.stylex.ts`, press
 * feedback). A mouse keeps `:active`; under a coarse primary pointer the press
 * controller marks a believed press with `data-astryx-press`, and a finger
 * paints the press from that attribute instead of `:active`, which would
 * paint on touch-down and outlive a scroll.
 */
const COARSE_POINTER_QUERY = '(pointer: coarse)';
const ACTIVE_PSEUDO = /:active(?![^-\w])/g;
const PRESS_ON = `[${dataAttr('press')}="on"]`;
const PRESSABLE = `[${dataAttr('pressable')}]`;
const PRESS_BELIEVED_SELECTOR =
	`:is(${PRESS_ON}, ` +
	`${PRESS_ON} :where(:not(${PRESSABLE}, ${PRESS_ON} ${PRESSABLE} *)), ` +
	`:where(:not(${PRESSABLE})):has(${PRESS_ON}))`;

/**
 * How many media surfaces of alternating modes, one inside another, a
 * color-mode block tells apart.
 */
const NEAREST_SURFACE_DEPTH = 5;

/**
 * An on-media surface: a side, or a side a surface takes on a dark page
 * (written beside the light-page side when the two differ).
 */
type MediaSurface =
	| MediaSide
	| `${MediaSide}@dark-page`
	| `${MediaSide}@dark-page-preference`
	| `${MediaSide}@unflipped`
	| `${MediaSide}@unflipped-preference`;

/** The side a surface key draws. */
function sideOf(surface: MediaSurface): MediaSide {
	return surface.split('@')[0] as MediaSide;
}

/**
 * The ancestors that make a theme's page dark, inside its `@scope`: a forced
 * dark root, or a system root under no forced mode while the page root names
 * dark. With `preference`, the conditions where the reader's preference
 * decides instead, which a `prefers-color-scheme: dark` block wraps.
 */
function darkPageConditions(preference: boolean): string[] {
	const system = `:scope:not([${THEME_MODE_ATTR}="light"], [${THEME_MODE_ATTR}="dark"])`;
	const forcedAround = `:is([${THEME_MODE_ATTR}="light"], [${THEME_MODE_ATTR}="dark"])`;
	const unforced = `${system}:not(${forcedAround} *)`;
	return preference
		? [`${unforced}:where(${ROOT_SCHEME_UNNAMED} *)`, `${forcedAround} ${system}`]
		: [`:scope[${THEME_MODE_ATTR}="dark"]`, `${unforced}:where(${rootSchemeIs('dark')} *)`];
}

/**
 * Media-surface selector, e.g. for `[data-astryx-media="dark"]`. A dark-page
 * surface key (`light@dark-page`) selects a surface that takes that side on a
 * dark page, under the conditions that make the page dark; its `-preference`
 * form holds the conditions a `prefers-color-scheme` block must wrap.
 */
function mediaSelector(surface: MediaSurface): string {
	const [side, page] = surface.split('@') as [MediaSide, string | undefined];
	const own = `[${MEDIA_ATTR}="${side}"]`;
	if (page === undefined) {
		return own;
	}
	if (page.startsWith('unflipped')) {
		// The side a surface names for a light page, except where a dark page
		// takes the other side on it: there, none of this side's rules applies.
		const other: MediaSide = side === 'dark' ? 'light' : 'dark';
		const flipped = [
			...darkPageConditions(false),
			...(page === 'unflipped-preference' ? darkPageConditions(true) : [])
		].map((condition) => `${condition} ${mediaDarkPageIs(other)}`);
		return `${own}:where(:not(${flipped.join(', ')}))`;
	}
	// The page's conditions add no specificity, as a root color-mode block's
	// do: the copy weighs what the surface's own side selector weighs.
	return darkPageConditions(page === 'dark-page-preference')
		.map((condition) => `:where(${condition}) ${mediaDarkPageIs(side)}`)
		.join(', ');
}

/**
 * Selectors for elements whose nearest surface draws `side`, where `outer`
 * is a surface that draws `side` (a flipped surface on a dark page).
 */
function darkPageNearestIs(outer: string, side: MediaSide): string[] {
	const other: MediaSide = side === 'dark' ? 'light' : 'dark';
	const pair = `${mediaSelector(other)} ${mediaSelector(side)}`;
	return Array.from({ length: Math.floor((NEAREST_SURFACE_DEPTH - 1) / 2) }, (_, depth) => {
		const chain = [outer, ...Array.from({ length: depth }, () => pair)].join(' ');
		return `${chain} *:not(${chain} ${mediaSelector(other)} *)`;
	});
}

function nearestSurfaceIs(mode: MediaSide): string[] {
	const other: MediaSide = mode === 'dark' ? 'light' : 'dark';
	const chain = (length: number, last: MediaSide) =>
		Array.from({ length }, (_, i) =>
			mediaSelector((length - 1 - i) % 2 === 0 ? last : last === mode ? other : mode)
		).join(' ');
	return Array.from(
		{ length: NEAREST_SURFACE_DEPTH - 1 },
		(_, i) => `:scope ${chain(i + 1, mode)} *:not(:scope ${chain(i + 2, other)} *)`
	);
}

function indent(text: string, by = '\t'): string {
	return text
		.split('\n')
		.map((line) => (line.length > 0 ? by + line : line))
		.join('\n');
}

function declarations(tokens: Record<string, string>): string {
	return Object.entries(tokens)
		.map(([name, value]) => `${name}: ${value};`)
		.join('\n');
}

/** `backgroundColor` → `background-color`. Custom properties pass through. */
function toCssProperty(name: string): string {
	if (name.startsWith('--')) return name;
	return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatDeclValue(value: unknown): string {
	if (Array.isArray(value)) {
		return resolveTokenValue(value as unknown as TokenValue);
	}
	if (typeof value === 'string') {
		return value;
	}
	return String(value);
}

/** Padding properties that trigger container token mapping. */
const PADDING_PROPS = new Set([
	'padding',
	'paddingBlock',
	'paddingInline',
	'paddingBlockStart',
	'paddingBlockEnd',
	'paddingInlineStart',
	'paddingInlineEnd'
]);

/**
 * Physical block-axis longhands, and the logical longhand each one *is* in every
 * horizontal writing mode.
 */
const PHYSICAL_BLOCK_PADDING_PROPS: Record<string, string> = {
	paddingTop: 'paddingBlockStart',
	paddingBottom: 'paddingBlockEnd'
};

/**
 * Every padding spelling the container expansion consumes.
 */
const CONTAINER_PADDING_PROPS = new Set([
	...PADDING_PROPS,
	...Object.keys(PHYSICAL_BLOCK_PADDING_PROPS)
]);

/**
 * The corner longhands of `border-radius`, each with the corner name its
 * derived variable takes. Physical and logical corners stay apart.
 */
const RADIUS_CORNER_PROPS: Record<string, string> = {
	borderTopLeftRadius: 'top-left',
	borderTopRightRadius: 'top-right',
	borderBottomRightRadius: 'bottom-right',
	borderBottomLeftRadius: 'bottom-left',
	borderStartStartRadius: 'start-start',
	borderStartEndRadius: 'start-end',
	borderEndStartRadius: 'end-start',
	borderEndEndRadius: 'end-end'
};

/**
 * The four corners of a `border-radius` value, as its longhands take them
 * (top-left first, clockwise; an elliptical corner keeps both radii,
 * `8px 4px`), or null when it is not one radius of one to four corners on
 * each side of an optional `/`.
 *
 * @example radiusCorners('0 0 6px 6px') -> ['0', '0', '6px', '6px']
 * @example radiusCorners('8px 4px / 2px') -> ['8px 2px', '4px 2px', '8px 2px', '4px 2px']
 */
export function radiusCorners(value: string): string[] | null {
	// The `/` between the horizontal and the vertical radii, outside
	// parentheses (`calc(1rem / 2)` is one length).
	let depth = 0;
	let slash = -1;
	for (let i = 0; i < value.length; i++) {
		const char = value[i];
		if (char === '(') {
			depth++;
		} else if (char === ')') {
			depth--;
		} else if (char === '/' && depth === 0) {
			if (slash !== -1) {
				return null;
			}
			slash = i;
		}
	}
	const sides = (slash === -1 ? [value] : [value.slice(0, slash), value.slice(slash + 1)]).map(
		(side) => {
			const parts = splitTopLevelWhitespace(side.trim());
			if (parts.length < 1 || parts.length > 4) {
				return null;
			}
			const [a, b = a, c = a, d = b] = parts;
			return [a, b, c, d];
		}
	);
	if (sides.some((side) => side == null)) {
		return null;
	}
	const [h, v] = sides as string[][];
	return h.map((x, i) => (v && v[i] !== x ? `${x} ${v[i]}` : x));
}

interface ParsedPadding {
	blockStart?: string;
	blockEnd?: string;
	inline?: string;
	inlineStart?: string;
	inlineEnd?: string;
}

/**
 * Parses CSS padding shorthand/longhand into block/inline values.
 */
function parsePadding(props: [string, string][]): ParsedPadding {
	const result: ParsedPadding = {};

	for (const [rawProp, value] of props) {
		const prop = PHYSICAL_BLOCK_PADDING_PROPS[rawProp] ?? rawProp;
		switch (prop) {
			case 'padding': {
				const parts = value.trim().split(/\s+/);
				if (parts.length === 1) {
					result.blockStart = parts[0];
					result.blockEnd = parts[0];
					result.inline = parts[0];
				} else if (parts.length === 2) {
					result.blockStart = parts[0];
					result.blockEnd = parts[0];
					result.inline = parts[1];
				} else if (parts.length >= 3) {
					result.blockStart = parts[0];
					result.inline = parts[1];
					result.blockEnd = parts[2];
				}
				break;
			}
			case 'paddingBlock': {
				const parts = value.trim().split(/\s+/);
				result.blockStart = parts[0];
				result.blockEnd = parts[1] ?? parts[0];
				break;
			}
			case 'paddingInline': {
				const parts = value.trim().split(/\s+/);
				if (parts.length === 1) {
					result.inline = parts[0];
				} else {
					result.inlineStart = parts[0];
					result.inlineEnd = parts[1];
				}
				break;
			}
			case 'paddingBlockStart':
				result.blockStart = value;
				break;
			case 'paddingBlockEnd':
				result.blockEnd = value;
				break;
			case 'paddingInlineStart':
				result.inlineStart = value;
				break;
			case 'paddingInlineEnd':
				result.inlineEnd = value;
				break;
		}
	}

	return result;
}

/**
 * Expands parsed padding into the component-scoped public tokens
 * (`--astryx-card-padding` and its directional siblings).
 */
function expandContainerPadding(component: string, parsed: ParsedPadding): [string, string][] {
	const prefix = cssVar(`${component}-padding`);
	const tokens: [string, string][] = [];

	const effectiveInlineStart = parsed.inlineStart ?? parsed.inline;
	const effectiveInlineEnd = parsed.inlineEnd ?? parsed.inline;
	const inlineSymmetric =
		effectiveInlineStart != null &&
		effectiveInlineEnd != null &&
		effectiveInlineStart === effectiveInlineEnd;

	const allSame =
		inlineSymmetric &&
		parsed.blockStart != null &&
		parsed.blockEnd != null &&
		effectiveInlineStart === parsed.blockStart &&
		parsed.blockStart === parsed.blockEnd;

	if (allSame) {
		tokens.push([prefix, effectiveInlineStart ?? '']);
		return tokens;
	}

	if (parsed.inlineStart != null || parsed.inlineEnd != null) {
		if (effectiveInlineStart != null) {
			tokens.push([`${prefix}-inline-start`, effectiveInlineStart]);
		}
		if (effectiveInlineEnd != null) {
			tokens.push([`${prefix}-inline-end`, effectiveInlineEnd]);
		}
	} else if (parsed.inline != null) {
		tokens.push([`${prefix}-inline`, parsed.inline]);
	}
	if (parsed.blockStart != null) {
		tokens.push([`${prefix}-block-start`, parsed.blockStart]);
	}
	if (parsed.blockEnd != null) {
		tokens.push([`${prefix}-block-end`, parsed.blockEnd]);
	}

	return tokens;
}

/**
 * Applies the derived-var registry to one style key's resolved declarations.
 */
function applyDerivedVars(component: string, props: [string, string][]): [string, string][] {
	const derivedProps: [string, string][] = [];
	const replacedProps = new Set<string>();
	let containerExpanded = false;

	const cornerProps = new Map<string, string>();
	const cornerVarRoots = getDerivedVars(component, 'borderRadius')
		.filter((entry) => entry.corners)
		.flatMap((entry) => entry.vars ?? []);

	for (const [prop, value] of props) {
		if (cornerVarRoots.length > 0) {
			if (prop === 'borderRadius') {
				const corners = radiusCorners(value);
				for (const varName of cornerVarRoots) {
					for (const name of Object.values(RADIUS_CORNER_PROPS)) {
						cornerProps.delete(`${varName}-${name}`);
					}
					if (corners) {
						PHYSICAL_RADIUS_CORNERS.forEach((name, i) => {
							cornerProps.set(`${varName}-${name}`, corners[i]);
						});
						for (const name of LOGICAL_RADIUS_CORNERS) {
							cornerProps.set(`${varName}-${name}`, 'initial');
						}
					}
				}
			} else if (prop in RADIUS_CORNER_PROPS) {
				for (const varName of cornerVarRoots) {
					const name = `${varName}-${RADIUS_CORNER_PROPS[prop]}`;
					cornerProps.delete(name);
					cornerProps.set(name, value);
				}
			}
		}

		const paddingDerived =
			PADDING_PROPS.has(prop) && prop !== 'padding' ? getDerivedVars(component, 'padding') : [];

		for (const entry of [...getDerivedVars(component, prop), ...paddingDerived]) {
			if (entry.expand === 'container' && PADDING_PROPS.has(prop)) {
				containerExpanded = true;
			}
			if (entry.replaces === true) {
				replacedProps.add(prop);
			}
			for (const varName of entry.vars ?? []) {
				derivedProps.push([varName, value]);
			}
		}

		if (
			prop in PHYSICAL_BLOCK_PADDING_PROPS &&
			getDerivedVars(component, 'padding').some((e) => e.expand === 'container')
		) {
			containerExpanded = true;
		}
	}

	let finalProps = props;
	if (containerExpanded) {
		const parsed = parsePadding(props.filter(([p]) => CONTAINER_PADDING_PROPS.has(p)));
		finalProps = [
			...props.filter(([p]) => !CONTAINER_PADDING_PROPS.has(p)),
			...expandContainerPadding(component, parsed)
		];
	}

	if (replacedProps.size > 0) {
		finalProps = finalProps.filter(([p]) => !replacedProps.has(p));
	}

	derivedProps.push(...cornerProps);
	return [...finalProps, ...derivedProps];
}

/**
 * Guard appended to a themed `:hover` rule so it cannot match a disabled
 * element.
 */
const HOVER_DISABLED_GUARD = ':where(:not(:disabled,[aria-disabled="true"]))';

/** Insert the disabled guard into a `:hover` pseudo, keeping any pseudo-element last. */
function guardHoverPseudo(pseudo: string): string {
	if (!/^:hover(?![-\w])/.test(pseudo) || pseudo.includes('[aria-disabled')) {
		return pseudo;
	}
	const pseudoElement = pseudo.indexOf('::');
	return pseudoElement === -1
		? pseudo + HOVER_DISABLED_GUARD
		: pseudo.slice(0, pseudoElement) + HOVER_DISABLED_GUARD + pseudo.slice(pseudoElement);
}

/**
 * The rules for one themed pseudo-class override. A themed `:active` follows
 * the press model: the `:active` rule applies only off a coarse pointer, and
 * under one the press attribute takes its place.
 */
function pseudoRules(baseSelector: string, pseudo: string, declarationsText: string): string[] {
	if (!ACTIVE_PSEUDO.test(pseudo)) {
		ACTIVE_PSEUDO.lastIndex = 0;
		return [`${baseSelector}${guardHoverPseudo(pseudo)} {\n${indent(declarationsText)}\n}`];
	}
	ACTIVE_PSEUDO.lastIndex = 0;
	const pressed = pseudo.replace(ACTIVE_PSEUDO, PRESS_BELIEVED_SELECTOR);
	return [
		`@media not all and ${COARSE_POINTER_QUERY} {\n${indent(`${baseSelector}${guardHoverPseudo(pseudo)} {\n${indent(declarationsText)}\n}`)}\n}`,
		`@media ${COARSE_POINTER_QUERY} {\n${indent(`${baseSelector}${pressed} {\n${indent(declarationsText)}\n}`)}\n}`
	];
}

function propsToDeclRecord(pairs: [string, string][]): Record<string, string> {
	const resolved: Record<string, string> = {};
	for (const [name, value] of pairs) {
		resolved[toCssProperty(name)] = value;
	}
	return resolved;
}

/**
 * Emit rules for a component overrides map into `rules`, handling derived
 * vars, pseudo-class lowering vs pseudo-element as-written, and `@light`/`@dark`
 * color-mode blocks.
 */
function emitComponentMapRules(
	components: ComponentOverrides,
	rules: string[],
	{
		surface,
		darkPageSidesSet = new Set<MediaSide>()
	}: {
		surface?: MediaSurface;
		darkPageSidesSet?: ReadonlySet<MediaSide>;
	} = {}
): void {
	const media = surface ? mediaSelector(surface) : undefined;

	for (const [component, styleKeys] of Object.entries(components)) {
		const baseClass = `.${stableClassName(component)}`;

		for (const [styleKey, styles] of Object.entries(styleKeys)) {
			const keySelector = `${baseClass}${parseStyleKey(styleKey)}`;
			const baseSelector = media ? `:is(${media}) :is(${keySelector})` : keySelector;

			const emitBlock = (
				block: StyleOverrides,
				selector: string,
				wrap: (rule: string) => string,
				withModes: boolean
			): void => {
				const props: [string, string][] = [];
				const nested: [string, StyleBlock][] = [];

				for (const [prop, value] of Object.entries(block)) {
					if (value === undefined) continue;
					if (
						isPlainObject(value) &&
						(prop.startsWith(':') || (withModes && (prop === '@light' || prop === '@dark')))
					) {
						nested.push([prop, value as StyleBlock]);
						continue;
					}
					props.push([prop, formatDeclValue(value)]);
				}

				const expanded = propsToDeclRecord(applyDerivedVars(component, props));
				if (Object.keys(expanded).length > 0) {
					rules.push(wrap(`${selector} {\n${indent(declarations(expanded))}\n}`));
				}

				for (const [pseudo, pseudoStyles] of nested) {
					if (!pseudo.startsWith(':')) continue;
					const pseudoClass =
						pseudo.startsWith(':') &&
						!pseudo.includes('::') &&
						!/:(before|after|first-line|first-letter)(?![-\w])/i.test(pseudo);

					const rawEntries: [string, string][] = [];
					for (const [pProp, pVal] of Object.entries(pseudoStyles)) {
						if (pVal === undefined) continue;
						rawEntries.push([pProp, formatDeclValue(pVal)]);
					}
					const finalPseudoPairs = pseudoClass
						? applyDerivedVars(component, rawEntries)
						: rawEntries;
					const declRecord = propsToDeclRecord(finalPseudoPairs);
					if (Object.keys(declRecord).length === 0) continue;

					for (const rule of pseudoRules(selector, pseudo, declarations(declRecord))) {
						rules.push(wrap(rule));
					}
				}

				if (!withModes) return;

				// Color-mode blocks follow the rules they refine at the same weight.
				// Dark comes before light, as the onDark and onLight surface overrides do.
				for (const name of ['dark', 'light'] as const) {
					const modeStyles = nested.find(([key]) => key === `@${name}`)?.[1];
					if (!modeStyles) continue;

					const modeEmit = (at: string, modeWrap: (rule: string) => string) =>
						emitBlock(modeStyles, at, modeWrap, false);

					if (surface) {
						if (sideOf(surface) === name) {
							modeEmit(selector, wrap);
						}
						continue;
					}

					const inside = (ancestor: string) => `:is(${selector}):where(${ancestor} *)`;
					const outsideSurfaces = `:where(:not(:scope [${MEDIA_ATTR}] *))`;
					modeEmit(`${inside(`:scope[${THEME_MODE_ATTR}="${name}"]`)}${outsideSurfaces}`, wrap);

					const system = `:scope:not([${THEME_MODE_ATTR}="light"], [${THEME_MODE_ATTR}="dark"])`;
					const forcedAround = `:is([${THEME_MODE_ATTR}="light"], [${THEME_MODE_ATTR}="dark"])`;
					const preference = (rule: string) =>
						wrap(`@media (prefers-color-scheme: ${name}) {\n${indent(rule)}\n}`);
					const unforcedSystem = `${inside(`${system}:not(${forcedAround} *)`)}${outsideSurfaces}`;
					modeEmit(`${unforcedSystem}:where(${rootSchemeIs(name)} *)`, wrap);
					modeEmit(`${unforcedSystem}:where(${ROOT_SCHEME_UNNAMED} *)`, preference);
					modeEmit(`${inside(`${forcedAround} ${system}`)}${outsideSurfaces}`, preference);

					const nearest = `:is(${selector}):where(${nearestSurfaceIs(name).join(', ')})`;
					const onDarkPage = (side: MediaSide, pref: boolean) =>
						darkPageConditions(pref).flatMap((condition) =>
							darkPageNearestIs(`${condition} ${mediaDarkPageIs(side)}`, side)
						);
					const byPreference = (rule: string) =>
						wrap(`@media (prefers-color-scheme: dark) {\n${indent(rule)}\n}`);
					const others = [...darkPageSidesSet].filter((side) => side !== name);
					if (others.length === 0) {
						modeEmit(nearest, wrap);
					} else {
						const plain = others.flatMap((side) => onDarkPage(side, false));
						const preferred = others.flatMap((side) => onDarkPage(side, true));
						modeEmit(`${nearest}:where(:not(${plain.join(', ')}))`, (rule) =>
							wrap(`@media not all and (prefers-color-scheme: dark) {\n${indent(rule)}\n}`)
						);
						modeEmit(
							`${nearest}:where(:not(${[...plain, ...preferred].join(', ')}))`,
							byPreference
						);
					}
					if (darkPageSidesSet.has(name)) {
						modeEmit(`:is(${selector}):where(${onDarkPage(name, false).join(', ')})`, wrap);
						modeEmit(`:is(${selector}):where(${onDarkPage(name, true).join(', ')})`, byPreference);
					}
				}
			};

			emitBlock(styles, baseSelector, (rule) => rule, true);
		}
	}
}

/**
 * The Link color props whose color Core tints on hover.
 */
const LINK_HOVER_TINTED = ['primary', 'secondary', 'accent'] as const;

/**
 * Hover tint pins for Link when a theme touches `link`. On hover Core mixes
 * the hover tint into these colors, so the pin holds that tint of the prop's
 * color at `:where(:hover)` specificity — a theme's own `:hover` color wins.
 */
function linkHoverOverrideRules(
	components: ComponentOverrides | undefined,
	surface?: MediaSurface
): string[] {
	if (!components || !('link' in components)) return [];
	const base = `.${stableClassName('link')}`;
	const prefix = surface ? `:is(${mediaSelector(surface)}) :is(${base}` : base;
	const suffixClose = surface ? ')' : '';

	return LINK_HOVER_TINTED.map((colorName) => {
		const pin = `${prefix}${parseStyleKey(`color:${colorName}`)}${suffixClose}`;
		return `@media (hover: hover) {\n\t${pin}:where(:hover)${HOVER_DISABLED_GUARD} { color: color-mix(in srgb, var(--color-text-${colorName}), var(--color-tint-hover) 15%); }\n}`;
	});
}

function componentRules(theme: DefinedTheme): string[] {
	const rules: string[] = [];
	const components = withoutUnsetComponents(theme.components);
	const darkPageSidesSet = darkPageSides(resolveModes({ ...theme.localTokens, ...theme.tokens }));

	if (components) {
		emitComponentMapRules(components, rules, { darkPageSidesSet });
		rules.push(...linkHoverOverrideRules(components));
	}

	rules.push(...sizeOverrideRules(components));

	return rules;
}

/**
 * Text `size` values mapped to their raw font-size token.
 */
const TEXT_SIZE_TOKEN_MAP: Record<string, string> = {
	'4xs': 'var(--font-size-4xs)',
	'3xs': 'var(--font-size-3xs)',
	'2xs': 'var(--font-size-2xs)',
	xsm: 'var(--font-size-xs)',
	sm: 'var(--font-size-sm)',
	base: 'var(--font-size-base)',
	lg: 'var(--font-size-lg)',
	xl: 'var(--font-size-xl)',
	'2xl': 'var(--font-size-2xl)',
	'3xl': 'var(--font-size-3xl)',
	'4xl': 'var(--font-size-4xl)'
};

/**
 * `size`-prop font-size overrides for Text.
 */
function sizeOverrideRules(components: ComponentOverrides | undefined): string[] {
	if (!components || !('text' in components)) return [];

	const base = `.${stableClassName('text')}`;
	return Object.entries(TEXT_SIZE_TOKEN_MAP).map(
		([size, value]) => `${base}${parseStyleKey(`size:${size}`)} {\n\tfont-size: ${value};\n}`
	);
}

/**
 * CSS for the on-media surfaces — the token and component overrides that apply
 * inside a `<MediaTheme>`.
 */
function onMediaRules(theme: DefinedTheme): string[] {
	const parts: string[] = [];

	const emitSurface = (surface: MediaSurface, out: string[]): void => {
		const side = sideOf(surface);
		const onMedia = side === 'dark' ? theme.__onDark : theme.__onLight;
		if (!onMedia) return;

		const media = mediaSelector(surface);

		if (Object.keys(onMedia.tokens).length > 0) {
			out.push(`${media} {\n${indent(declarations(onMedia.tokens))}\n}`);
		}

		const components = withoutUnsetComponents(onMedia.components);
		if (components) {
			emitComponentMapRules(components, out, { surface });
			out.push(...linkHoverOverrideRules(components, surface));
		}
	};

	const flipped = darkPageSides(resolveModes({ ...theme.localTokens, ...theme.tokens }));

	/** Every token this side writes, the other side's copy writes again. */
	const coveredBy = (side: MediaSide, other: MediaSide): boolean => {
		const own = side === 'dark' ? theme.__onDark : theme.__onLight;
		const its = other === 'dark' ? theme.__onDark : theme.__onLight;
		if (!own) return true;
		if (!its || withoutUnsetComponents(own.components)) return false;
		return Object.keys(own.tokens).every((token) => token in its.tokens);
	};

	for (const side of ['dark', 'light'] as const) {
		const other: MediaSide = side === 'dark' ? 'light' : 'dark';
		if (!flipped.has(other) || coveredBy(side, other)) {
			emitSurface(side, parts);
			continue;
		}
		const byScheme: string[] = [];
		emitSurface(`${side}@unflipped`, byScheme);
		if (byScheme.length > 0) {
			parts.push(
				`@media not all and (prefers-color-scheme: dark) {\n${indent(byScheme.join('\n\n'))}\n}`
			);
		}
		const byPreference: string[] = [];
		emitSurface(`${side}@unflipped-preference`, byPreference);
		if (byPreference.length > 0) {
			parts.push(`@media (prefers-color-scheme: dark) {\n${indent(byPreference.join('\n\n'))}\n}`);
		}
	}

	for (const side of flipped) {
		emitSurface(`${side}@dark-page`, parts);
		const byPreference: string[] = [];
		emitSurface(`${side}@dark-page-preference`, byPreference);
		if (byPreference.length > 0) {
			parts.push(`@media (prefers-color-scheme: dark) {\n${indent(byPreference.join('\n\n'))}\n}`);
		}
	}

	return parts;
}

/**
 * The on-media block on its own, as upstream's `generateOnMediaCSS` exposes it.
 */
export function generateOnMediaCSS(theme: DefinedTheme): string {
	const rules = onMediaRules(theme);
	if (rules.length === 0) return '';

	const scopeSelector = `[${THEME_ATTR}="${theme.name}"]`;
	return `@scope (${scopeSelector}) to (${THEME_SCOPE_TO}) {\n${indent(rules.join('\n\n'))}\n}`;
}

/**
 * Upstream's `@layer reset` prose block: the theme's typography and text
 * colours applied to *bare* HTML elements.
 */
function proseResetRules(_theme: DefinedTheme): string[] {
	const val = (key: string) => `var(${key})`;

	const role = (name: string) => ({
		'font-size': val(`--text-${name}-size`),
		'font-weight': val(`--text-${name}-weight`),
		'line-height': val(`--text-${name}-leading`)
	});

	const rules: string[] = [
		`:where(h1, h2, h3, h4, h5, h6) {\n${indent(
			declarations({
				'font-family': 'var(--font-family-heading)',
				color: 'var(--color-text-primary)'
			})
		)}\n}`
	];

	for (const level of [1, 2, 3, 4, 5, 6]) {
		rules.push(`:where(h${level}) {\n${indent(declarations(role(`heading-${level}`)))}\n}`);
	}

	rules.push(
		`:where(p) {\n${indent(
			declarations({
				'font-family': 'var(--font-family-body)',
				...role('body'),
				color: 'var(--color-text-primary)'
			})
		)}\n}`
	);

	rules.push(
		`:where(small) {\n${indent(
			declarations({ ...role('supporting'), color: 'var(--color-text-secondary)' })
		)}\n}`
	);

	rules.push(
		`:where(code, pre) {\n${indent(
			declarations({
				'font-family': 'var(--font-family-code)',
				'font-size': val('--text-code-size'),
				'line-height': val('--text-code-leading')
			})
		)}\n}`
	);

	rules.push(
		`:where(hr) {\n${indent(
			declarations({ border: 'none', 'border-top': '1px solid var(--color-border)' })
		)}\n}`
	);

	return rules;
}

function adaptationInnerRules(
	adaptation: ResolvedAdaptationRule,
	darkPageSidesSet: ReadonlySet<MediaSide>
): string[] {
	const parts: string[] = [];
	const mergedTokens = { ...adaptation.tokens, ...adaptation.localTokens };
	if (Object.keys(mergedTokens).length > 0) {
		parts.push(`:scope {\n${indent(declarations(mergedTokens))}\n}`);
	}
	const components = withoutUnsetComponents(adaptation.components);
	if (components) {
		emitComponentMapRules(components, parts, { darkPageSidesSet });
		parts.push(...linkHoverOverrideRules(components));
		parts.push(...sizeOverrideRules(components));
	}
	return parts;
}

/**
 * One adaptation rule's `@media` block, at the indentation
 * {@link generateThemeCss} has always emitted for it.
 */
function adaptationRuleBlock(
	adaptation: ResolvedAdaptationRule,
	scopeSelector: string,
	darkPageSidesSet: ReadonlySet<MediaSide>
): string {
	const inner = adaptationInnerRules(adaptation, darkPageSidesSet).join('\n\n');
	return `@media ${adaptation.query} {\n  @scope (${scopeSelector}) to (${THEME_SCOPE_TO}) {\n${indent(inner)}\n  }\n}`;
}

/**
 * Generate CSS for a theme's ordered adaptation rules, as upstream's
 * `generateAdaptationCSS` exposes it.
 */
export function generateAdaptationCSS(theme: DefinedTheme): ThemeCSSOutput {
	const scopeSelector = `[${THEME_ATTR}="${theme.name}"]`;
	const darkPageSidesSet = darkPageSides(resolveModes({ ...theme.localTokens, ...theme.tokens }));
	const blocks = theme.__adaptationRules
		.filter(
			(adaptation) =>
				Boolean(adaptation.query) && adaptationInnerRules(adaptation, darkPageSidesSet).length > 0
		)
		.map((adaptation) => adaptationRuleBlock(adaptation, scopeSelector, darkPageSidesSet));
	return { prose: '', component: blocks.join('\n\n') };
}

/**
 * A theme's rules split by the layer they belong in, as upstream's
 * `generateThemeRulesSplit` returns them.
 */
export interface ThemeRulesSplit {
	component: string[];
	prose: string[];
}

/**
 * A theme's rules, grouped by target layer but *not* wrapped in `@scope` or
 * `@layer` — the shape a caller that composes its own stylesheet needs.
 *
 * @param theme A theme returned by `defineTheme`.
 */
export function generateThemeRulesSplit(theme: DefinedTheme): ThemeRulesSplit {
	const component: string[] = [];

	const scopeTokens = theme.resolvedTokens;
	if (Object.keys(scopeTokens).length > 0) {
		component.push(`:scope {\n${indent(declarations(scopeTokens))}\n}`);
	}
	if (theme.resolvedTokens['--font-family-body'] != null) {
		component.push(':scope {\n\tfont-family: var(--font-family-body);\n}');
	}

	component.push(...componentRules(theme));

	return { component, prose: proseResetRules(theme) };
}

/**
 * A theme's rules as one flat list — upstream's `generateThemeRules(theme)`.
 *
 * @param theme A theme returned by `defineTheme`.
 */
export function generateThemeRules(theme: DefinedTheme): string[] {
	const { component, prose } = generateThemeRulesSplit(theme);
	return [...component, ...prose];
}

/**
 * Output from {@link generateThemeCSS} — two CSS blocks for different layers.
 */
export interface ThemeCSSOutput {
	prose: string;
	component: string;
}

/**
 * The `--color-data-*` defaults as one unscoped `:root` block — upstream's
 * `generateDataTokenDefaultsCSS()`.
 *
 * @internal Not exported from `@astryx-sv/core/theme`.
 */
export function generateDataTokenDefaultsCSS(): string {
	return `:root {\n${indent(declarations(dataTokenDefaults))}\n}`;
}

/**
 * A theme's two `@scope` blocks, **without** layer wrappers — upstream's
 * `generateThemeCSS(theme)`, and the shape `<Theme>` consumes.
 *
 * @param theme A theme returned by `defineTheme`.
 */
export function generateThemeCSS(theme: DefinedTheme): ThemeCSSOutput {
	const scopeSelector = `[${THEME_ATTR}="${theme.name}"]`;
	const scope = (rules: string[]): string =>
		`@scope (${scopeSelector}) to (${THEME_SCOPE_TO}) {\n${rules.join('\n\n')}\n}`;

	const { component, prose } = generateThemeRulesSplit(theme);

	const proseCss = prose.length > 0 ? scope(prose) : '';
	let componentCss = component.length > 0 ? scope(component) : '';

	const darkPageSidesSet = darkPageSides(resolveModes({ ...theme.localTokens, ...theme.tokens }));
	for (const adaptation of theme.__adaptationRules) {
		if (!adaptation.query) continue;
		const inner = adaptationInnerRules(adaptation, darkPageSidesSet);
		if (inner.length === 0) continue;
		const adaptationCss = `@media ${adaptation.query} {\n${scope(inner)}\n}`;
		componentCss = componentCss ? `${componentCss}\n\n${adaptationCss}` : adaptationCss;
	}

	const onMedia = generateOnMediaCSS(theme);
	if (onMedia) {
		componentCss = componentCss ? `${componentCss}\n\n${onMedia}` : onMedia;
	}

	return { prose: proseCss, component: componentCss };
}

/**
 * Generates the full stylesheet for a theme.
 *
 * @param theme A theme returned by `defineTheme`.
 */
export function generateThemeCss(theme: DefinedTheme): string {
	const scopeSelector = `[${THEME_ATTR}="${theme.name}"]`;

	const { component: blocks, prose } = generateThemeRulesSplit(theme);

	const inner = indent(blocks.join('\n\n'));
	const scoped = `@scope (${scopeSelector}) to (${THEME_SCOPE_TO}) {\n${inner}\n}`;

	const parts = [`/* @generated from the ${theme.name} theme definition — do not edit. */`, ''];

	if (prose.length > 0) {
		const proseScoped =
			`@scope (${scopeSelector}) to (${THEME_SCOPE_TO}) {\n` + `${indent(prose.join('\n\n'))}\n}`;
		parts.push('@layer reset {', indent(proseScoped), '}', '');
	}

	parts.push(`@layer ${THEME_LAYER} {`, indent(scoped), '}');

	const darkPageSidesSet = darkPageSides(resolveModes({ ...theme.localTokens, ...theme.tokens }));
	for (const adaptation of theme.__adaptationRules) {
		if (!adaptation.query) continue;
		if (adaptationInnerRules(adaptation, darkPageSidesSet).length === 0) continue;
		parts.push(
			'',
			`@layer ${THEME_LAYER} {`,
			indent(adaptationRuleBlock(adaptation, scopeSelector, darkPageSidesSet)),
			'}'
		);
	}

	const onMedia = generateOnMediaCSS(theme);
	if (onMedia) {
		parts.push('', `@layer ${THEME_LAYER} {`, indent(onMedia), '}');
	}

	parts.push('');
	return parts.join('\n');
}
