import type { ComponentOverrides } from './define-theme.js';

/**
 * Ported from Astryx's `theme/mergeComponents.ts`.
 *
 * One merge rule for component overrides, shared by `extends` inheritance,
 * generated type-scale rules, and the `onDark`/`onLight` surfaces. Merging is
 * per style key and per property; a restated pseudo-class block replaces the
 * base's whole.
 */

/** A value a theme's component map can hold: a CSS value, tuple, or a block. */
type StyleValue = string | number | boolean | null | undefined | object;

/** The style keys that hold a block for one color mode. */
const COLOR_MODE_KEYS = ['@light', '@dark'] as const;

/**
 * Reads each entry through `read` and drops an entry that reads as undefined.
 * An object that loses all its entries becomes undefined. A null, an array or
 * a non-object returns unchanged, and so does an object with no changes.
 */
function readEntries<T>(
	value: T,
	read: (entry: StyleValue, key: string) => StyleValue
): T | undefined {
	if (value === null || typeof value !== 'object' || Array.isArray(value)) {
		return value;
	}
	const entries = Object.entries(value);
	let changed = false;
	const kept: [string, unknown][] = [];
	for (const [key, entry] of entries) {
		const set = entry === undefined ? undefined : read(entry as StyleValue, key);
		if (set === undefined) {
			changed = true;
			continue;
		}
		changed ||= set !== entry;
		kept.push([key, set]);
	}
	if (entries.length > 0 && kept.length === 0) {
		return undefined;
	}
	return changed ? (Object.fromEntries(kept) as T) : value;
}

/**
 * A style key's value without the properties it leaves undefined, at every
 * depth. A pseudo-class block that empties stays, empty: a restated
 * pseudo-class block still replaces the base's. A color-mode block that
 * empties is not set, as a property is not.
 */
function withoutUndefined(value: StyleValue, key: string): StyleValue {
	const set = readEntries(value, withoutUndefined);
	return set === undefined && !(COLOR_MODE_KEYS as ReadonlyArray<string>).includes(key) ? {} : set;
}

/**
 * A component style map without what it leaves undefined: a component, a
 * style key, or a property at any depth is not set, and so is a component
 * or style key whose every value is. Every layer that reads a theme's
 * component map (the merge, each resolved layer, the stylesheet) reads it
 * through this.
 */
export function withoutUnsetComponents(
	map: ComponentOverrides | undefined
): ComponentOverrides | undefined {
	return readEntries(map, (rules: StyleValue): StyleValue =>
		readEntries(rules, (styles: StyleValue): StyleValue => readEntries(styles, withoutUndefined))
	);
}

/**
 * Deep-merge component style maps **three levels deep** — component, then style
 * key, then the declarations within it — so `overrides` wins per style key and
 * every component and key the base declared that the overrides do not mention is
 * carried through untouched.
 */
export function deepMergeComponents(
	inheritedMap?: ComponentOverrides,
	ownMap?: ComponentOverrides
): ComponentOverrides | undefined {
	const base = withoutUnsetComponents(inheritedMap);
	const overrides = withoutUnsetComponents(ownMap);
	if (!base && !overrides) {
		return undefined;
	}
	if (!base) {
		return overrides;
	}
	if (!overrides) {
		return base;
	}

	const result: ComponentOverrides = {};
	for (const [component, styleKeys] of Object.entries(base)) {
		result[component] = { ...styleKeys };
	}

	for (const [component, styleKeys] of Object.entries(overrides)) {
		if (!result[component]) {
			result[component] = { ...styleKeys };
			continue;
		}
		for (const [styleKey, styles] of Object.entries(styleKeys)) {
			const merged = { ...result[component][styleKey], ...styles };
			// A color-mode block merges by property too, as the style key does.
			for (const mode of COLOR_MODE_KEYS) {
				const inherited = result[component][styleKey]?.[mode];
				const own = styles[mode];
				if (
					typeof inherited === 'object' &&
					inherited !== null &&
					!Array.isArray(inherited) &&
					typeof own === 'object' &&
					own !== null &&
					!Array.isArray(own)
				) {
					merged[mode] = { ...inherited, ...own };
				}
			}
			result[component][styleKey] = merged;
		}
	}

	return result;
}
