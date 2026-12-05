/** PORTS: theme/derivedVarRegistry.test.ts */

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	derivedVarRegistry,
	getDerivedVars,
	radiusCornerVars
} from '$lib/theme/derived-var-registry.js';

/**
 * Astryx's `theme/derivedVarRegistry.test.ts`, ported case for case — **10
 * upstream `it` declarations at the 0.5.0 pin, 10 here**, in upstream's order and under
 * upstream's titles. Nothing dropped, nothing added. Two of the ten are declared
 * inside a loop over the discovered components, so the case count that actually
 * runs is higher on both sides and tracks the tree.
 *
 * A **server** project file (`*.test.ts`), as upstream's is: it reads source and
 * doc files off disk and never renders anything.
 *
 * This is a **guard**, not a unit test — it is the check that would have caught
 * the three documented theming targets that shipped at 0.4.5 rendering no class
 * at all. It scans every component's source for CSS custom property
 * declarations, checks each against that component's `.doc.mjs` `theming.vars[]`,
 * and checks that `derivedVarRegistry` agrees with the `derived[]` those docs
 * declare.
 *
 * ## Four translations, none of them a case
 *
 * **Where components live.** Upstream's are `src/<Name>/` and their doc file is
 * `<Name>.doc.mjs`; this port's are `src/lib/components/<kebab-name>/` with a
 * `<PascalName>.doc.mjs` beside them. A directory with no doc file named for it
 * is skipped on both sides — which is how upstream's own `Chat` behaves too, and
 * why this port's `chat/` is likewise not checked (there is no `Chat.doc.mjs`
 * because upstream ships no `Chat.tsx`; recorded in `port/debts.md`).
 *
 * **How the doc file is loaded.** Upstream `require()`s a CommonJS `.doc.mjs`
 * whose shape is `{docs: {...}}`; this port's are ESM with a default export, so
 * they are loaded with `import()` and read off `.default`. The doc files are
 * generated from upstream's, so the theming blocks being compared are upstream's
 * own prose either way.
 *
 * **What counts as a declaration.** Upstream matches `'--x':` — a quoted object
 * key — because a React component writes its custom properties in a style
 * object. This port writes them two ways: as object keys in `.stylex.ts`, and as
 * text inside a `style` attribute in `.svelte`. Matching only the first would
 * leave the extractor blind to a whole class of declaration upstream's is not
 * blind to — `--_tree-indent` is exactly that case, declared in both trees and
 * visible only to upstream's. So `.svelte` files are additionally scanned for a
 * bare `--x:`. It finds three vars the strict pattern misses and nothing else;
 * no component here has a `<style>` block for it to misread.
 *
 * **Two more structural vars.** `--_app-shell-header-height` and
 * `--_sheet-budget` join `STRUCTURAL_VARS`. Both are written by JavaScript at
 * runtime — a measured header height and a mobile-keyboard budget — which is
 * what that list is for; upstream's own entry for the first is
 * `--appshell-header-height`, the name its own tree used when the list was
 * written. Neither is a theming lever, and documenting them to satisfy the guard
 * would be inventing doc prose upstream does not have.
 */

const SRC_DIR = resolve(__dirname, '../lib/components');

interface DerivedDocEntry {
	property: string;
	vars?: string[];
	expand?: string;
	corners?: boolean;
}

type ComponentDocModule = {
	default?: {
		theming?: {
			vars?: { name: string }[];
			derived?: DerivedDocEntry[];
		};
	};
};

// ---------------------------------------------------------------------------
// Source scanning: find CSS custom property declarations in component files
// ---------------------------------------------------------------------------

/**
 * Structural/runtime vars that are NOT component-specific theming vars.
 * These are set by JS at runtime or cascade through layout — they don't
 * belong in derived[] because they aren't things theme authors write.
 */
const STRUCTURAL_VARS = new Set([
	'--container-padding',
	'--container-padding-inline',
	'--container-padding-inline-start',
	'--container-padding-inline-end',
	'--edge-inset-start',
	'--edge-inset-end',
	'--container-padding-block-start',
	'--container-padding-block-end',
	'--container-max-height',
	'--layout-padding-inner-x',
	'--layout-padding-inner-y',
	'--layout-padding-outer-x',
	'--layout-padding-outer-y',
	'--layout-padding-own-outer-x',
	'--layout-padding-own-outer-y',
	'--layout-alignment-width',
	'--_layout-flush-block-start',
	'--_layout-flush-block-end',
	'--layout-content-width',
	'--appshell-header-height',
	// This port's name for the same measured height, published on the shell by
	// the header's resize observer. See the header's fourth translation.
	'--_app-shell-header-height',
	'--dialog-dir-x',
	'--dialog-dir-y',
	'--indicator-color',
	'--indicator-width',
	'--table-resize-height',
	// sticky-columns plugin: opaque backdrop (overridable) + the row overlay it
	// replays on pinned cells. Structural/runtime, not themeable design tokens.
	'--table-sticky-background',
	// A header cell's inline inset, the room its content may grow into before
	// its label truncates, and the last column's container edge inset that the
	// room reads (table-header-cell.svelte, table.stylex.ts). Private runtime
	// plumbing, never authored by a theme.
	'--_table-header-inline',
	'--_table-header-end-room',
	'--_table-edge-inline-end',
	// The word-break a wrap cell takes for its table's layout (base-table.svelte,
	// table.stylex.ts). Private runtime plumbing, never authored by a theme.
	'--_table-cell-word-break',
	// The white-space a header cell takes for its table's layout under wrap
	// (base-table.svelte, table.stylex.ts). Private runtime plumbing, never
	// authored by a theme.
	'--_table-header-white-space',
	'--separator-display',
	'--astryx-section-padding',
	// The height a BottomSheet may grow into when the mobile keyboard is open,
	// written per-frame from the visual viewport.
	'--_sheet-budget'
]);

const KEY_PATTERN = /['"](--(\w[\w-]*))['"]\s*:/g;
/** Svelte writes custom properties as text in a `style` attribute, not as object keys. */
const INLINE_PATTERN = /--(\w[\w-]*)\s*:/g;

function isComponentVar(varName: string): boolean {
	// Skip token vars (--color-*, --spacing-*, --radius-*, etc.)
	if (/^--(color|spacing|radius|shadow|duration|ease|transition|font|text|size)-/.test(varName)) {
		return false;
	}
	if (STRUCTURAL_VARS.has(varName)) return false;
	// Skip vars that start with structural prefixes
	if (/^--(container-|layout-|edge-|component-)/.test(varName)) return false;
	return true;
}

/**
 * Extract component-specific CSS custom property names from a source file.
 *
 * Private (`--_*`) vars are INCLUDED. They are internal in the sense that a
 * theme author does not set them directly, but they are still part of the
 * documented theming surface (`theming.vars[]` with `private: true`) and are
 * how derived[] entries connect a standard CSS property to a component.
 */
function extractComponentVars(filePath: string): string[] {
	const content = readFileSync(filePath, 'utf-8');
	const vars = new Set<string>();

	for (const [, varName] of content.matchAll(KEY_PATTERN)) {
		if (isComponentVar(varName)) vars.add(varName);
	}
	if (filePath.endsWith('.svelte')) {
		for (const [, name] of content.matchAll(INLINE_PATTERN)) {
			const varName = `--${name}`;
			if (isComponentVar(varName)) vars.add(varName);
		}
	}
	return [...vars];
}

// ---------------------------------------------------------------------------
// Discovery: scan all component directories
// ---------------------------------------------------------------------------

interface ComponentInfo {
	dir: string;
	sourceVars: string[];
	docVars: string[];
	docDerived: DerivedDocEntry[];
}

const pascalCase = (dir: string): string =>
	dir
		.split('-')
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join('');

async function discoverComponents(): Promise<ComponentInfo[]> {
	const results: ComponentInfo[] = [];
	const dirs = readdirSync(SRC_DIR, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name);

	for (const dir of dirs) {
		const dirPath = join(SRC_DIR, dir);
		const dirEntries = readdirSync(dirPath);
		// Find source files with component vars, excluding tests and declarations.
		const sourceFiles = dirEntries
			.filter(
				(f) =>
					(f.endsWith('.svelte') || f.endsWith('.ts')) &&
					!f.includes('.test.') &&
					!f.endsWith('.doc.mjs') &&
					!f.endsWith('.d.ts')
			)
			.map((f) => join(dirPath, f));

		const allVars = new Set<string>();
		for (const f of sourceFiles) {
			for (const v of extractComponentVars(f)) allVars.add(v);
		}
		if (allVars.size === 0) continue;

		// Only check component directories (those with a doc file named after the
		// directory). Match against the on-disk listing rather than existsSync so
		// the comparison is case-exact everywhere — on case-insensitive
		// filesystems (macOS, Windows) existsSync would match a differently-cased
		// sibling and pull in a directory CI never checks.
		const docName = `${pascalCase(dir)}.doc.mjs`;
		if (!dirEntries.includes(docName)) continue;

		let docVars: string[] = [];
		let docDerived: DerivedDocEntry[] = [];
		try {
			const mod = (await import(pathToFileURL(join(dirPath, docName)).href)) as ComponentDocModule;
			docVars = (mod.default?.theming?.vars || []).map((v) => v.name);
			docDerived = mod.default?.theming?.derived || [];
		} catch {
			/* skip */
		}

		results.push({ dir, sourceVars: [...allVars], docVars, docDerived });
	}
	return results;
}

// ---------------------------------------------------------------------------
// Known mapping: component dir → registry key
// ---------------------------------------------------------------------------

// A component whose doc's derived entries span two targets (a switch's
// field and thumb) maps to each, in the doc's order.
const DIR_TO_REGISTRY_KEY: Record<string, string | string[]> = {
	avatar: 'avatar',
	banner: 'banner',
	button: 'button',
	card: 'card',
	chat: 'chat',
	'checkbox-input': 'checkbox-input',
	'context-menu': 'context-menu',
	dialog: 'dialog',
	'dropdown-menu': 'dropdown-menu',
	field: 'field',
	'hover-card': 'hover-card',
	'number-input': 'number-input',
	popover: 'popover',
	'progress-bar': 'progress-bar-mark',
	section: 'section',
	'segmented-control': 'segmented-control',
	switch: ['switch-field', 'switch-thumb'],
	table: 'table-row',
	'bottom-sheet': 'bottom-sheet',
	item: 'item',
	'text-area': 'text-area'
};

/**
 * Private system variables a component sets that are never a theming surface:
 * no component documents them, and a theme never writes them. Each is named by
 * the record that requires it. Ported from upstream's list of the same name.
 */
const PRIVATE_SYSTEM_VARS = new Set([
	// List FR5 and the container-padding record's corner geometry: a bleeding
	// List passes its first and last rows the container corner they take.
	'--_list-corner-start-start',
	'--_list-corner-start-end',
	'--_list-corner-end-start',
	'--_list-corner-end-end',
	// The container-padding record's corner geometry: a rounded Card or Dialog
	// hands the radius of each of its corners to the shared corner publication
	// beside container().
	'--_container-corner-start-start',
	'--_container-corner-start-end',
	'--_container-corner-end-start',
	'--_container-corner-end-end',
	// A rounded host's radius, copied for the shared corner reading in
	// layout/container-corners.stylex.ts. The host's own radius variables are
	// the theme surface.
	'--_container-host-radius',
	...radiusCornerVars('--_container-host-radius'),
	// The container-padding record's block-edge bleed: a padding publisher
	// gives its block padding only to a direct first or last Table.
	'--_container-bleed-block-start',
	'--_container-bleed-block-end',
	// Badge FR5 and Button FR2: a primary or destructive Button passes its fill
	// pair to a neutral Badge in its content, which paints the pair inverted.
	'--_button-fill',
	'--_button-on-fill',
	// spec:AST-025 FR22: an adopter of the shared scroll-edge fade sets the
	// clear band at the edge and the fade length on its viewport.
	'--_scroll-fade-inset',
	'--_scroll-fade-length'
]);

/**
 * Vars that are intentionally set by one component for use by another
 * (cross-component vars). These are documented in the *consuming* component's
 * doc, not the *setting* component's doc.
 *
 * e.g. Carousel and Thumbnail set --_button-radius for their child Buttons,
 * but --_button-radius is documented in Button's doc.
 */
const CROSS_COMPONENT_VARS: Record<string, string[]> = {
	carousel: ['--_button-radius'],
	thumbnail: ['--_button-radius'],
	chat: ['--_button-radius'],
	// AvatarGroupOverflow sets the overlap for the Avatars it lays out; Avatar
	// owns and documents it (and sets it itself when it is the group root).
	'avatar-group': ['--_avatar-group-overlap'],
	// BreadcrumbItem tunes the DropdownMenu it opens.
	breadcrumbs: [
		'--_dropdown-menu-radius',
		'--_dropdown-menu-padding',
		...radiusCornerVars('--_dropdown-menu-radius')
	],
	// SelectableCard draws its selection ring through the Card shadow slot.
	'selectable-card': ['--_card-ring'],
	// Toolbar offsets the TabList indicator it hosts.
	toolbar: ['--_tab-indicator-bottom'],
	// The destructive item variant recolors the Item it renders; Item owns,
	// documents and reads both slots.
	'dropdown-menu': ['--_item-label-color', '--_item-description-color'],
	// List's edge treatments read the inline inset of the Item each ListItem
	// renders, and `edge="flush"` zeroes it; Item owns, documents and reads it.
	list: ['--_item-inset-inline'],
	// The layer content boundary stops structural channels that ancestors set:
	// Stepper's connector gap and Text's overflow-wrap. Both are owned and
	// documented by the component that sets them, as upstream's registry lists.
	layer: ['--step-connector-gap', '--_astryx-text-overflow-wrap']
};

/**
 * Documented vars that intentionally have NO derived[] entry — a theme author
 * cannot reach them by writing a standard CSS property, only by targeting the
 * component's own theming surface.
 *
 * Each entry is a deliberate classification, so a NEW var has to be argued into
 * the list rather than slipping past on its name. The list should shrink over
 * time, not grow.
 */
/**
 * Vars this port declares in source but upstream 0.7.13's generated docs do not
 * list. They are local implementation details of the Svelte surface — the
 * Field status overlap, the press overlay shared by SelectableCard and
 * Thumbnail, the Tree focus layer and the Spinner's arc fraction. None is a
 * theming lever upstream documents, so the guard excludes them rather than
 * requiring invented doc prose.
 */
const LOCAL_ONLY_VARS = new Set([
	// A rounded padding publisher's corner slots (Card, Dialog). The host sets
	// them and `containerCornerStyles.publish` reads them; the `--container-corner-*`
	// values they hand to a child are in the shipped CSS but upstream documents
	// neither as a theming lever.
	'--_container-corner-block-start',
	// Port-only implementation channels: the overflow-wrap cascade channel, the
	// sheet reserve, Layer's keyboard caps, ProgressBar's compositor fill,
	// Table's bleed/divider slots and the press/keyboard internals below.
	'--_astryx-text-overflow-wrap',
	'--_sheet-reserve',
	'--_layer-keyboard-max-block-size',
	'--_layer-keyboard-overflow',
	'--_layer-keyboard-inset-block-end',
	'--_progress-bar-pulse',
	'--_progress-bar-pulse-curve',
	'--_progress-bar-pulse-floor',
	'--_progress-bar-fill',
	'--_progress-bar-move',
	'--_progress-bar-curve',
	'--_progress-bar-flip',
	'--_progress-bar-min',
	'--_table-row-divider-width',
	'--_table-bleed-block-start',
	'--_table-bleed-block-end',
	'--_indicator-press-image',
	'--_item-label-color',
	'--_item-description-color',
	'--_power-search-sheet-hit-inset',
	'--_power-search-sheet-hit-content',
	'--step-connector-gap',
	'--_container-corner-block-end',
	'--_field-status-overlap',
	'--_press-overlay',
	'--_tree-focus-z',
	'--spinner-arc-fraction',
	// The sheet drag-to-close writes these on the dialog for its backdrop: the
	// dim's opacity and the fade's duration and easing. They are private
	// behavior values, not a standard property on the sheet target.
	'--_sheet-scrim-opacity',
	'--_sheet-scrim-duration',
	'--_sheet-scrim-easing',
	// While the press controller paints a selection control's press, the
	// indicator's `:active` fill stays off. A theme author changes the press
	// through the shared press tokens, not this switch.
	'--_indicator-active-press'
]);

const VARS_WITHOUT_DERIVED_MAPPING = new Set([
	// No standard CSS property maps onto these — they are component behaviors.
	'--button-focus-offset',
	'--button-icon-only-aspect',
	'--_avatar-group-overlap',
	'--_codeblock-gutter-width',
	// The page's direction, read with :dir(rtl) on the block root so the
	// gutter mirrors; a theme has no direction to set.
	'--_codeblock-direction',
	'--_tab-indicator-bottom',
	// Hit-area outset on a ::after overlay — `inset` on a pseudo-element is not
	// a property a theme author sets on the component.
	'--_thumbnail-hit-inset',
	// Placement and swipe lifecycle values are private Toast behavior. A theme
	// author controls the surface transform/opacity as a whole, not these values.
	'--_toast-slide-y',
	'--_toast-swipe-y',
	'--_toast-swipe-exit-y',
	'--_toast-swipe-opacity',
	'--_toast-swipe-scale',
	// The sheet drag-to-close writes these on the dialog for its backdrop: the
	// dim's opacity and the fade's duration and easing. They are private
	// behavior values, not a standard property on the sheet target.
	// While the press controller paints a selection control's press, the
	// indicator's `:active` fill stays off. A theme author changes the press
	// through the shared press tokens, not this switch.
	// Geometry of the touch hit layer past a divided ListItem's border, such as
	// a divided row's divider (0 on the last row). The ::after layer adds it to
	// its offset so the band starts past the border. It is the layer's geometry,
	// not a property a theme author sets; a theme changes the divider through
	// `--border-width`, which this follows.
	'--_hit-border-bottom',
	// Indentation and row-spacing metrics: --tree-list-indent is the authorable
	// step, --_tree-indent the per-row distance TreeListItem computes from it.
	// --tree-list-row-gap is applied as half a padding-block on each row wrapper,
	// not as gap on the list, so no standard property on the tree-list target
	// maps onto it; a theme sets the var directly.
	'--tree-list-indent',
	'--_tree-indent',
	'--tree-list-row-gap',
	// Composed into a single box-shadow list on the card, so neither maps 1:1
	// onto boxShadow — setting one through a derived entry would clobber the
	// other.
	'--_card-elevation',
	'--_card-ring',
	// The colour inside that composed ring, for a variant only a theme knows.
	// It is one component of one shadow in the list, so no standard property
	// maps onto it either — a theme sets it beside the fill it has to contrast.
	'--selectable-card-ring-color',
	// The spinner's ring is drawn as an SVG circle, so none of its four vars is
	// a CSS property of the element carrying the theme target: `width` and
	// `borderWidth` would name a box the ring is not, and a `color` mapping
	// would take the label's text color with it. They are public vars a theme
	// sets directly under a size- or shade-variant key.
	'--spinner-diameter',
	'--spinner-stroke-width',
	'--spinner-color',
	'--spinner-track-color'
]);

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

const components = await discoverComponents();

describe('component CSS vars are documented and themeable', () => {
	for (const { dir, sourceVars, docVars, docDerived } of components) {
		const crossVars = new Set(CROSS_COMPONENT_VARS[dir] || []);
		// The theme pipeline writes each corner variable of a `corners` entry, so
		// the entry documents them.
		const cornerVars = new Set(
			docDerived.filter((d) => d.corners).flatMap((d) => (d.vars || []).flatMap(radiusCornerVars))
		);

		it(`${dir}: all source vars are in doc file`, () => {
			const undocumented = sourceVars.filter(
				(v) =>
					!docVars.includes(v) &&
					!crossVars.has(v) &&
					!cornerVars.has(v) &&
					!LOCAL_ONLY_VARS.has(v) &&
					!PRIVATE_SYSTEM_VARS.has(v)
			);
			expect(
				undocumented,
				`${dir} has undocumented CSS vars in source: ${undocumented.join(', ')}. ` +
					`Add them to ${pascalCase(dir)}.doc.mjs theming.vars[] and add a derived[] ` +
					`entry mapping the standard CSS property to the internal var.`
			).toEqual([]);
		});

		it(`${dir}: documented vars have derived entries for theming`, () => {
			// Every var that maps to a standard CSS property should have a
			// derived entry so theme authors can write standard CSS.
			const derivedVarNames = new Set(docDerived.flatMap((d) => d.vars || []));
			const derivedExpands = docDerived.filter((d) => d.expand).map((d) => d.expand);
			const hasContainerExpand = derivedExpands.includes('container');

			const missingDerived = docVars.filter((varName) => {
				// Cross-component vars are handled by the owning component
				if (crossVars.has(varName)) return false;
				// Check if this var is covered by a derived entry
				if (derivedVarNames.has(varName)) return false;
				// Container expansion covers padding-related vars
				if (hasContainerExpand && varName.includes('padding')) return false;
				return true;
			});

			// Everything that is not explicitly classified as unmappable must have
			// a derived[] entry.
			const themeableVars = missingDerived.filter(
				(v) => !VARS_WITHOUT_DERIVED_MAPPING.has(v) && !LOCAL_ONLY_VARS.has(v)
			);

			expect(
				themeableVars,
				`${dir} has vars that should be themeable via derived[]: ${themeableVars.join(', ')}. ` +
					`Add derived[] entries in ${pascalCase(dir)}.doc.mjs mapping standard CSS ` +
					`properties (borderRadius, padding) to these internal vars — or, if ` +
					`no standard property maps onto them, add them to ` +
					`VARS_WITHOUT_DERIVED_MAPPING with the reason.`
			).toEqual([]);
		});
	}
});

describe('derivedVarRegistry ↔ doc file consistency', () => {
	for (const { dir, docDerived } of components) {
		const mapped = DIR_TO_REGISTRY_KEY[dir];
		if (!mapped || docDerived.length === 0) continue;
		const keys = [mapped].flat();
		const key = keys.join(', ');

		it(`${dir} (${key}): registry matches doc derived`, () => {
			for (const k of keys) expect(derivedVarRegistry[k]).toBeDefined();
			expect(keys.flatMap((k) => derivedVarRegistry[k] ?? [])).toEqual(docDerived);
		});
	}

	// Catch new doc files with derived that have no registry key mapping
	it('every doc with theming.derived has a registry mapping', () => {
		const missing: string[] = [];
		for (const { dir, docDerived } of components) {
			if (docDerived.length === 0) continue;
			const mapped = DIR_TO_REGISTRY_KEY[dir];
			if (!mapped) {
				missing.push(
					`${dir}: has theming.derived but no DIR_TO_REGISTRY_KEY mapping. ` +
						`Add the mapping and a derivedVarRegistry entry.`
				);
			} else {
				for (const key of [mapped].flat()) {
					if (!derivedVarRegistry[key]) {
						missing.push(`${dir} (${key}): has theming.derived but no derivedVarRegistry entry.`);
					}
				}
			}
		}
		expect(missing).toEqual([]);
	});

	it('registry has no orphan entries', () => {
		const validKeys = new Set(Object.values(DIR_TO_REGISTRY_KEY).flat());
		const orphans = Object.keys(derivedVarRegistry).filter((k) => !validKeys.has(k));
		expect(orphans).toEqual([]);
	});
});

describe('getDerivedVars', () => {
	it('returns matching entries for card borderRadius', () => {
		const result = getDerivedVars('card', 'borderRadius');
		expect(result).toHaveLength(1);
		expect(result[0].vars).toEqual(['--_card-radius']);
	});

	it('returns empty for unknown component', () => {
		expect(getDerivedVars('unknown', 'borderRadius')).toEqual([]);
	});

	it('returns empty for unregistered property', () => {
		expect(getDerivedVars('card', 'color')).toEqual([]);
	});

	it('marks textarea paddingInline as replacing the source property', () => {
		const result = getDerivedVars('textarea', 'paddingInline');
		expect(result).toHaveLength(1);
		expect(result[0].vars).toEqual(['--_textarea-inline-padding']);
		expect(result[0].replaces).toBe(true);
	});

	it('marks progressbar-mark width and height as replacing the source property', () => {
		for (const [property, varName] of [
			['width', '--_progressbar-mark-width'],
			['height', '--_progressbar-mark-height']
		]) {
			const result = getDerivedVars('progressbar-mark', property);
			expect(result).toHaveLength(1);
			expect(result[0].vars).toEqual([varName]);
			expect(result[0].replaces).toBe(true);
		}
	});
});
