import * as stylex from '@stylexjs/stylex';
import { sx, type StyleArg, type SvelteStyleAttrs } from '../../internal/sx.js';
import {
	inputStatusBorderStyles,
	inputStatusHoverShadowStyles,
	inputWrapperStyles
} from '../field/input-styles.stylex.js';
import type { InputStatusType } from '../field/types.js';
import { groupStyles } from '../input-group/group-styles.stylex.js';
import { layerViewportInset } from '../layer/layer-viewport-inset.stylex.js';
import { reducedMotionFadeConsts } from '../../motion/reduced-motion.stylex.js';
import {
	borderVars,
	colorVars,
	durationVars,
	easeVars,
	focusVars,
	fontWeightVars,
	radiusVars,
	sizeVars,
	spacingVars,
	typeScaleVars,
	typographyVars
} from '../../styles/tokens.stylex.js';
import { focusOutlineStyles } from '../../utils/focus-outline.stylex.js';
import { focusWithinOwner } from '../../private-attributes/focus-owner.stylex.js';
import { inputDisabledFocusStyles } from '../field/input-disabled-focus.stylex.js';
import { interactionOverlayStyles } from '../../utils/interaction-overlay.stylex.js';
import { selectorPresentationStyles } from './selector-presentation.stylex.js';

/**
 * Ported from Astryx's `Selector/Selector.tsx`, where the styles are inline in
 * the component file rather than in a module of their own. The group names
 * (`styles`/`sizeStyles`/`itemSizeStyles`) are upstream's, so none is renamed.
 *
 * `styles.itemCheckmark` is **dead upstream** — declared and never applied (the
 * selected mark is the `check` indicator), so `dist/` folds it away entirely and
 * neither oracle mode has a counterpart to diff it against. Ported for parity
 * anyway, the same standing `tab-menu.stylex.ts`'s identically-named key has. It
 * is the reverse of a skip, as `Collapsible`'s `triggerDisabled` is.
 */

/**
 * The trigger's own list is open. A press does not scale the box then, so the
 * list anchors to the box at rest.
 */
const LAYER_OPEN = ':has([aria-expanded="true"])';

const styles = stylex.create({
	// Trigger container — the enhanced click target wrapping the combobox button and clear button as siblings
	triggerContainer: {
		position: 'relative',
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'space-between',
		gap: spacingVars['--spacing-2'],
		width: '100%',
		paddingBlock: spacingVars['--spacing-2'],
		paddingInline: spacingVars['--spacing-3'],
		fontFamily: typographyVars['--font-family-body'],
		fontSize: {
			default: typeScaleVars['--text-label-size'],
			// The 16px floor is iOS-only: iOS Safari zooms the page when a
			// focused control sits under 16px, and only iOS WebKit implements
			// -webkit-touch-callout to key the coarse-pointer floor to it.
			'@media (pointer: coarse)': {
				'@supports (-webkit-touch-callout: none)': `max(1rem, ${typeScaleVars['--text-label-size']})`
			}
		},
		// The line box is set per size in sizeStyles below, where it can be
		// capped to what that size token holds.
		color: colorVars['--color-text-primary'],
		cursor: {
			default: 'pointer',
			':is(:disabled,[aria-disabled="true"])': 'default'
		}
	},
	// Trigger button — the actual combobox button, visually integrated with the container
	trigger: {
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'space-between',
		gap: spacingVars['--spacing-2'],
		flexGrow: 1,
		flexShrink: 1,
		flexBasis: 0,
		minWidth: 0,
		padding: 0,
		margin: 0,
		borderWidth: 0,
		borderStyle: 'none',
		backgroundColor: 'transparent',
		fontFamily: 'inherit',
		fontSize: 'inherit',
		lineHeight: 'inherit',
		color: 'inherit',
		cursor: {
			default: 'pointer',
			':is(:disabled,[aria-disabled="true"])': 'default'
		},
		// The wrapper (inputWrapperStyles.base) renders the focus ring via
		// :focus-within when this button is focused, matching TextInput/NumberInput.
		// The button must not draw its own :focus-visible outline or the two stack
		// into a doubled ring over the trigger.
		outline: 'none'
	},
	triggerPlaceholder: {
		color: colorVars['--color-text-secondary']
	},
	triggerLabel: {
		flexGrow: 1,
		minWidth: 0,
		overflow: 'hidden',
		textOverflow: 'ellipsis',
		whiteSpace: 'nowrap',
		textAlign: 'start'
	},
	// Only what Icon does not already provide: `size="sm"` gives the 16px box
	// and `color` the token, but the glyph still must not shrink inside the flex
	// trigger.
	triggerIcon: {
		flexShrink: 0
	},
	// Rotation lives on the chevron glyph itself (passed through `xstyle`), not
	// on the layout wrapper above, so the icon's `selector-indicator-icon` theme
	// target and the open/closed transform sit on one element — a theme can
	// restyle the mark and its rotation through a single selector. The wrapper
	// keeps only layout. The status branch renders a different icon, so it never
	// picks these up and needs no transition opt-out.
	triggerIconRotation: {
		transitionProperty: 'transform',
		transitionDuration: durationVars['--duration-fast'],
		transitionTimingFunction: easeVars['--ease-standard'],
		transformOrigin: 'center'
	},
	triggerIconOpen: {
		transform: 'rotate(180deg)'
	},
	triggerGhost: {
		width: 'auto',
		borderWidth: 0,
		lineHeight: `max(${spacingVars['--spacing-5']}, 20px, 1rem)`,
		backgroundColor: 'transparent',
		boxShadow: {
			default: 'none',
			':hover:not(:focus-within):where(:not(:disabled,[aria-disabled="true"]))': {
				'@media (hover: hover)': 'none'
			},
			':focus-within': 'none'
		},
		fontWeight: fontWeightVars['--font-weight-medium'],
		transitionProperty: {
			default: 'background-image, background-color, color, opacity, transform',
			// The press scale goes at once as the list opens.
			[LAYER_OPEN]: 'background-image, background-color, color, opacity'
		},
		transform: {
			default: 'scale(1)',
			// A mouse press; under a coarse pointer the touch press model writes
			// `data-astryx-press` instead (see interaction-overlay.stylex.ts).
			[`:active:not(${LAYER_OPEN})`]: {
				default: 'scale(0.98)',
				'@media (pointer: coarse)': 'scale(1)'
			},
			[`[data-astryx-press="on"]:not(${LAYER_OPEN})`]: 'scale(0.98)'
		}
	},
	// Secondary is ghost's chrome with the resting fill of a secondary
	// button (`--color-neutral`): no border, no shadow, content width, so a
	// selector in a nav reads as the sibling of the secondary buttons and
	// segmented controls beside it instead of as a form field. The hover and
	// pressed answers come from the shared interaction overlay, layered over
	// the fill via backgroundImage.
	triggerSecondary: {
		width: 'auto',
		borderWidth: 0,
		lineHeight: `max(${spacingVars['--spacing-5']}, 20px, 1rem)`,
		backgroundColor: colorVars['--color-neutral'],
		boxShadow: {
			default: 'none',
			':hover:not(:focus-within):where(:not(:disabled,[aria-disabled="true"]))': {
				'@media (hover: hover)': 'none'
			},
			':focus-within': 'none'
		},
		fontWeight: fontWeightVars['--font-weight-medium'],
		transitionProperty: {
			default: 'background-image, background-color, color, opacity, transform',
			// The press scale goes at once as the list opens.
			[LAYER_OPEN]: 'background-image, background-color, color, opacity'
		},
		transform: {
			default: 'scale(1)',
			[`:active:not(${LAYER_OPEN})`]: {
				default: 'scale(0.98)',
				'@media (pointer: coarse)': 'scale(1)'
			},
			[`[data-astryx-press="on"]:not(${LAYER_OPEN})`]: 'scale(0.98)'
		}
	},
	triggerGhostDisabled: {
		backgroundImage: 'none',
		transform: {
			default: 'none',
			':active': 'none',
			'[data-astryx-press="on"]': 'none'
		}
	},
	triggerReadOnly: {
		cursor: 'default'
	},
	triggerGhostReadOnly: {
		backgroundImage: 'none',
		transform: {
			default: 'none',
			':active': 'none',
			'[data-astryx-press="on"]': 'none'
		}
	},

	// Clear button
	statusButton: {
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'center',
		padding: 0,
		margin: 0,
		borderWidth: 0,
		borderStyle: 'none',
		backgroundColor: 'transparent',
		color: 'inherit',
		cursor: {
			default: 'pointer',
			':is(:disabled,[aria-disabled="true"])': 'default'
		},
		borderRadius: radiusVars['--radius-element']
	},

	// A panel with a search field, capped as a whole.
	searchPanel: {
		display: 'flex',
		flexDirection: 'column',
		// No taller than its layer's block-size cap, which folds in the software
		// keyboard's. The search field's row keeps its height, and the list takes
		// what is left.
		maxHeight: stylex.firstThatWorks(
			`calc(${layerViewportInset.maxBlockSize})`,
			`calc(${layerViewportInset.maxBlockSizeFallback})`
		)
	},

	// Dropdown container
	dropdown: {
		boxSizing: 'border-box',
		// In a search panel, the list shrinks below its content to fit the cap.
		minHeight: 0,
		// 300 px, and no taller than its layer's block-size cap, which folds in
		// the software keyboard's: the list ends above the keyboard with the
		// layer.
		maxHeight: stylex.firstThatWorks(
			`min(300px, ${layerViewportInset.maxBlockSize})`,
			`min(300px, ${layerViewportInset.maxBlockSizeFallback})`
		),
		overflowY: 'auto',
		outline: 'none',
		paddingBlock: spacingVars['--spacing-1'],
		paddingInline: spacingVars['--spacing-1'],
		opacity: 1,
		// Under Reduce Motion the list appears at once on a fine pointer, and
		// takes the shared cross-fade on a coarse one.
		transitionProperty: 'opacity',
		transitionDuration: {
			default: durationVars['--duration-fast'],
			'@media (prefers-reduced-motion: reduce) and (pointer: coarse)':
				reducedMotionFadeConsts.duration,
			'@media (prefers-reduced-motion: reduce) and (not (pointer: coarse))': '0s'
		},
		transitionTimingFunction: {
			default: 'ease',
			'@media (prefers-reduced-motion: reduce) and (pointer: coarse)':
				reducedMotionFadeConsts.easing
		}
	},
	dropdownInput: {
		// The input trigger's text inset includes its border. Mirror that extra
		// pixel in the menu; the borderless ghost variant needs no correction.
		paddingInline: `calc(${spacingVars['--spacing-1']} + ${borderVars['--border-width']})`
	},
	// Scroll ownership by the browser's own signal, as the menus declare it: a
	// list whose options fit keeps every one-finger move, so a slide over the
	// options stays a slide; one that scrolls lets the browser pan it vertically
	// and cancel the press when it does. Both leave a two-finger pinch to the
	// browser, so the page stays zoomable over an open list.
	touchPinchZoom: {
		touchAction: 'pinch-zoom'
	},
	touchPanYPinchZoom: {
		touchAction: 'pan-y pinch-zoom',
		overscrollBehavior: 'contain'
	},
	// Same correction for the search row's gutter, so the search field and the
	// option rows share one left edge.
	searchRowInput: {
		paddingInline: `calc(${spacingVars['--spacing-1']} + ${borderVars['--border-width']})`
	},
	dropdownHidden: {
		opacity: 0,
		// A longhand: the shorthand would lose to the list's longhands.
		transitionProperty: 'none'
	},

	// Clamp the trigger width with the viewport cap. A CSS minimum otherwise
	// wins over the layer's maximum.
	popover: {
		minWidth: stylex.firstThatWorks(
			`min(anchor-size(width), ${layerViewportInset.maxInlineSize})`,
			`min(anchor-size(width), ${layerViewportInset.maxInlineSizeFallback})`,
			'anchor-size(width)'
		)
	},

	// Empty state
	emptyState: {
		padding: spacingVars['--spacing-3'],
		textAlign: 'center',
		color: colorVars['--color-text-secondary'],
		fontFamily: typographyVars['--font-family-body'],
		fontSize: typeScaleVars['--text-label-size'],
		lineHeight: typeScaleVars['--text-label-leading']
	},

	// Section heading. Plain secondary text, no rules — the same treatment
	// DropdownMenu and CommandPaletteGroup already use for a group heading in a
	// panel list. A labelled Divider (line–text–line) reads as a separator, and
	// next to the search row's own divider it stacked two rules a few pixels
	// apart.
	sectionHeading: {
		paddingBlock: spacingVars['--spacing-1'],
		paddingInline: spacingVars['--spacing-2'],
		fontFamily: typographyVars['--font-family-body'],
		fontSize: typeScaleVars['--text-supporting-size'],
		lineHeight: typeScaleVars['--text-supporting-leading'],
		color: colorVars['--color-text-secondary'],
		userSelect: 'none'
	},

	// Divider
	divider: {
		marginBlock: spacingVars['--spacing-1']
	},

	// Individual item
	item: {
		boxSizing: 'border-box',
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'space-between',
		gap: spacingVars['--spacing-2'],
		width: '100%',
		padding: spacingVars['--spacing-2'],
		borderRadius: radiusVars['--radius-element'],
		fontFamily: typographyVars['--font-family-body'],
		fontSize: typeScaleVars['--text-label-size'],
		lineHeight: typeScaleVars['--text-label-leading'],
		color: colorVars['--color-text-primary'],
		backgroundColor: 'transparent',
		borderWidth: 0,
		borderStyle: 'none',
		cursor: {
			default: 'pointer',
			':is(:disabled,[aria-disabled="true"])': 'default'
		},
		textAlign: 'start',
		outlineStyle: 'none'
	},
	itemContent: {
		display: 'flex',
		alignItems: 'center',
		gap: spacingVars['--spacing-2'],
		flex: 1,
		minWidth: 0
	},
	// The wrapper keeps a visible mark at either logical position and lets a
	// replacement indicator grow beyond the default 1rem minimum. When the
	// resolved indicator draws nothing, `:empty` removes the wrapper from layout
	// instead of reserving blank space. Selected and unselected labels may
	// therefore shift or have different available width by design.
	itemMarkColumn: {
		display: 'inline-flex',
		alignItems: 'center',
		justifyContent: 'center',
		flexShrink: 0,
		minWidth: '1rem',
		':empty': {
			display: 'none'
		}
	},
	itemCheckmark: {
		flexShrink: 0,
		width: 16,
		height: 16,
		color: colorVars['--color-icon-primary']
	},
	itemHighlighted: {
		backgroundColor: colorVars['--color-overlay-hover']
	},
	// The fill alone does not reach 3:1 against the listbox. After keyboard
	// input, the active option also draws the standard focus ring, inside the
	// row by its own width, as a focused menu row does.
	itemKeyboardHighlighted: {
		outlineWidth: focusVars['--focus-outline-width'],
		outlineStyle: focusVars['--focus-outline-style'],
		outlineColor: focusVars['--focus-outline-color'],
		outlineOffset: `calc(-1 * ${focusVars['--focus-outline-width']})`
	},
	itemSelected: {
		fontWeight: fontWeightVars['--font-weight-medium']
	},
	itemDisabled: {
		opacity: 0.5,
		cursor: 'default'
	},
	// Inside an `InputGroup` the group's own height is the row, and the trigger
	// takes it: `height: 100%` from `groupStyles.inGroup` can only govern if the
	// trigger stops asserting a floor of its own — otherwise a control sized above
	// its group (`<InputGroup size="md"><Selector size="lg">`) grows the row it was
	// supposed to sit in. The padding goes with it: the row is already the size
	// token, and the value box is centred in it.
	triggerInGroup: {
		minHeight: 0,
		paddingBlock: 0,
		lineHeight: `max(${spacingVars['--spacing-5']}, 20px, 1rem)`
	},
	// Wrapper for `renderValue` output. Takes the free width and clips
	// horizontally so a long value ellipsizes rather than widening the trigger;
	// vertically the content sizes the control, which the size styles below
	// handle.
	triggerValue: {
		flexGrow: 1,
		minWidth: 0,
		overflow: 'hidden',
		textAlign: 'start'
	},
	// Inside an `InputGroup` the row height is the group's, so the trigger clamps
	// its own value box to that row rather than asking the value to fit it: any
	// node is cut off at the row's edge instead of bleeding through the border
	// over whatever sits above and below the group. The rows the system draws
	// itself never reach the cut — the row-layout context folds them onto one
	// line first (`selector-row-layout-context.svelte.ts`).
	//
	// The clamp is a percentage, not the size token, because a group can be a
	// different size than the control inside it; the row is whatever the group
	// made it. That needs a definite height to resolve against, which is what
	// stretching the button provides.
	triggerButtonInGroup: {
		alignSelf: 'stretch'
	},
	triggerValueInGroup: {
		maxHeight: '100%'
	}
});

// The trigger is sized by PADDING, not by a fixed height, so it is the size
// token plus one text line for each extra line the value uses: 28/32/36 for one
// line, 48/52/56 for two with the default tokens, where the token and a text
// line are both multiples of 4 and the trigger lines up with the Buttons and
// inputs beside it. No prop picks the height — the content does.
//
// The line box is `--spacing-5`, floored at the 20px clear control and 1rem
// icons. When that row would not fit inside the size token's borders, it is
// capped at what the token holds, so a spacing scale taller than the token
// cannot push a one-line trigger past it. The cap never goes below 1.5em of the
// trigger's own font — the type scale's loosest target leading, a conservative
// bound above a label's glyph extent — so label text too large for the token
// keeps room rather than being clipped. Line box and padding read the same
// value; nothing changes wherever the row already fit. Ghost, secondary and
// grouped triggers keep the uncapped line box.
//
// Keep these calculations inline: a consumer's Babel preset can lower a
// module-scope helper to a function expression before StyleX evaluates this
// object, and StyleX cannot constant-evaluate that transformed helper.
const sizeStyles = stylex.create({
	sm: {
		minHeight: sizeVars['--size-element-sm'],
		lineHeight: `max(min(${spacingVars['--spacing-5']}, max(${sizeVars['--size-element-sm']} - 2 * ${borderVars['--border-width']}, 1.5em)), 20px, 1rem)`,
		paddingBlock: `calc((${sizeVars['--size-element-sm']} - max(min(${spacingVars['--spacing-5']}, max(${sizeVars['--size-element-sm']} - 2 * ${borderVars['--border-width']}, 1.5em)), 20px, 1rem) - 2 * ${borderVars['--border-width']}) / 2)`
	},
	md: {
		minHeight: sizeVars['--size-element-md'],
		lineHeight: `max(min(${spacingVars['--spacing-5']}, max(${sizeVars['--size-element-md']} - 2 * ${borderVars['--border-width']}, 1.5em)), 20px, 1rem)`,
		paddingBlock: `calc((${sizeVars['--size-element-md']} - max(min(${spacingVars['--spacing-5']}, max(${sizeVars['--size-element-md']} - 2 * ${borderVars['--border-width']}, 1.5em)), 20px, 1rem) - 2 * ${borderVars['--border-width']}) / 2)`
	},
	lg: {
		minHeight: sizeVars['--size-element-lg'],
		lineHeight: `max(min(${spacingVars['--spacing-5']}, max(${sizeVars['--size-element-lg']} - 2 * ${borderVars['--border-width']}, 1.5em)), 20px, 1rem)`,
		paddingBlock: `calc((${sizeVars['--size-element-lg']} - max(min(${spacingVars['--spacing-5']}, max(${sizeVars['--size-element-lg']} - 2 * ${borderVars['--border-width']}, 1.5em)), 20px, 1rem) - 2 * ${borderVars['--border-width']}) / 2)`
	}
});

/**
 * Size-specific overrides for dropdown list items.
 * Matches the pattern used by DropdownMenuItem so that
 * an `sm` selector renders compact list items, `md`/`lg` use
 * the base padding defined in `styles.item`.
 */
const itemSizeStyles = stylex.create({
	sm: {
		paddingBlock: spacingVars['--spacing-1'],
		paddingInline: spacingVars['--spacing-2']
	},
	md: {
		paddingBlock: spacingVars['--spacing-1-5']
	},
	lg: {}
});

/** Published from `selector.svelte`, derived from the size style keys. */
export type SelectorSize = keyof typeof sizeStyles;

/**
 * Visual style of the selector trigger. Declared here rather than in
 * `selector.svelte` because `selectorTriggerContainerAttrs` needs it, the same
 * arrangement `ButtonVariant` takes; upstream declares it in `Selector.tsx`
 * beside the styles it gates.
 *
 * Deliberately absent from `src/lib/index.ts`: upstream's `Selector/index.ts`
 * publishes `SelectorProps`/`SelectorSize`/`SelectorStatus`/`SelectorStatusType`
 * and withholds `SelectorVariant`, so the barrel does too — the standing
 * `SelectorOptionProps` already has.
 */
export type SelectorVariant = 'input' | 'secondary' | 'ghost';

/** The bordered surface wrapping the trigger button, spinner, clear and chevron. */
export function selectorTriggerContainerAttrs(
	size: SelectorSize,
	variant: SelectorVariant,
	statusType: InputStatusType | undefined,
	isDisabled: boolean,
	isReadOnly: boolean,
	hasSelectedItem: boolean,
	inGroup: boolean,
	isFocusRingSuppressed: boolean,
	xstyle: StyleArg
): SvelteStyleAttrs {
	return sx(
		inputWrapperStyles.base,
		styles.triggerContainer,
		sizeStyles[size],
		variant === 'ghost' && styles.triggerGhost,
		variant === 'secondary' && styles.triggerSecondary,
		// The borderless variants moved their hover/pressed overlay into the
		// shared module, under the same `variant !== 'input'` gate and in
		// upstream's position.
		variant !== 'input' && interactionOverlayStyles.backgroundImage,
		// A borderless trigger has no bordered wrapper of its own, so the shared
		// ring is what makes its keyboard focus visible (#4935/#4973).
		// `focusWithinOwner` rings only the marked trigger, so a clear or status
		// button inside does not light the row. A pointer-returned focus keeps the
		// suppressed arm below instead.
		variant !== 'input' && !isFocusRingSuppressed && focusWithinOwner,
		isFocusRingSuppressed && selectorPresentationStyles.pointerRestoredFocus,
		isDisabled && inputWrapperStyles.disabled,
		// The shared disabled style drops the focus ring; restore it while the
		// trigger, a direct child, has keyboard focus (`spec:AST-085` FR6).
		variant === 'input' && isDisabled && !isFocusRingSuppressed && inputDisabledFocusStyles.ring,
		isReadOnly && styles.triggerReadOnly,
		variant !== 'input' && isDisabled && styles.triggerGhostDisabled,
		variant !== 'input' && isReadOnly && styles.triggerGhostReadOnly,
		!hasSelectedItem && styles.triggerPlaceholder,
		variant === 'input' && statusType && inputStatusBorderStyles[statusType],
		variant === 'input' && statusType && !isDisabled && inputStatusHoverShadowStyles[statusType],
		variant !== 'ghost' && inGroup && groupStyles.inGroup,
		inGroup && styles.triggerInGroup,
		xstyle
	);
}

/** The `role="combobox"` button itself. */
export function selectorTriggerAttrs(inGroup: boolean, isReadOnly: boolean): SvelteStyleAttrs {
	return sx(
		styles.trigger,
		isReadOnly && styles.triggerReadOnly,
		inGroup && styles.triggerButtonInGroup
	);
}

/** The truncating label inside the trigger. */
export function selectorTriggerLabelAttrs(): SvelteStyleAttrs {
	return sx(styles.triggerLabel);
}

/** The box a `renderValue` snippet draws into, in place of the label. */
export function selectorTriggerValueAttrs(inGroup: boolean): SvelteStyleAttrs {
	return sx(styles.triggerValue, inGroup && styles.triggerValueInGroup);
}

/**
 * `xstyle` for the on-field status glyph — the no-shrink rule alone. The status
 * branch renders a different icon from the chevron, so it never picks up the
 * rotation and needs no transition opt-out.
 */
export const selectorTriggerIconStyle: StyleArg = styles.triggerIcon;

/**
 * `xstyle` for the chevron glyph: the no-shrink rule, the rotation transition,
 * and the flip while open. Handed to `Icon` so one element carries the mark, its
 * transform and the `selector-indicator-icon` theme target.
 */
export function selectorChevronXstyle(isOpen: boolean): StyleArg {
	return [styles.triggerIcon, styles.triggerIconRotation, isOpen && styles.triggerIconOpen];
}

/** The focusable status button that opens the `tooltip` variant's info-tip. */
export function selectorStatusButtonAttrs(): SvelteStyleAttrs {
	return sx(focusOutlineStyles.focusVisible, styles.statusButton);
}

/**
 * The scrolling `role="listbox"`, transparent until the overlay offset is
 * measured. `dropdownInput` mirrors the bordered trigger's extra pixel of text
 * inset; the borderless ghost variant needs no correction. `hasOverflow` picks
 * the touch-action the browser is allowed to claim: a list that fits keeps
 * one-finger slides, one that scrolls hands vertical panning to the browser.
 */
export function selectorDropdownAttrs(
	variant: SelectorVariant,
	isPositioned: boolean,
	hasOverflow: boolean
): SvelteStyleAttrs {
	return sx(
		styles.dropdown,
		hasOverflow ? styles.touchPanYPinchZoom : styles.touchPinchZoom,
		variant === 'input' && styles.dropdownInput,
		!isPositioned && styles.dropdownHidden
	);
}

/** The panel that holds the search row, its divider and the listbox. */
export function selectorSearchPanelAttrs(): SvelteStyleAttrs {
	return sx(styles.searchPanel);
}

/**
 * `xstyle` for the `PanelSearchInput` row — the same one-pixel gutter correction
 * `dropdownInput` applies, so the search field and the option rows share one
 * left edge. Only for the bordered variant, as upstream gates it.
 */
export const selectorSearchRowStyle: StyleArg = styles.searchRowInput;

/** The "No results found" row. */
export function selectorEmptyStateAttrs(): SvelteStyleAttrs {
	return sx(styles.emptyState);
}

/** The `aria-hidden` heading inside a `role="group"`. */
export function selectorSectionHeadingAttrs(): SvelteStyleAttrs {
	return sx(styles.sectionHeading);
}

/** A single `role="option"` row. */
export function selectorItemAttrs(
	size: SelectorSize,
	isHighlighted: boolean,
	isKeyboardHighlighted: boolean,
	isSelected: boolean,
	isDisabled: boolean
): SvelteStyleAttrs {
	return sx(
		styles.item,
		itemSizeStyles[size],
		isHighlighted && styles.itemHighlighted,
		isKeyboardHighlighted && styles.itemKeyboardHighlighted,
		isSelected && styles.itemSelected,
		isDisabled && styles.itemDisabled
	);
}

/** The option's content span, holding the icon and label. */
export function selectorItemContentAttrs(): SvelteStyleAttrs {
	return sx(styles.itemContent);
}

/** The reserved column the selection mark sits in, at either edge of the row. */
export function selectorItemMarkColumnAttrs(): SvelteStyleAttrs {
	return sx(styles.itemMarkColumn);
}

/** `xstyle` for a plain divider between options. */
export const selectorDividerStyle: StyleArg = styles.divider;

/**
 * `xstyle` for the layer container — upstream's `[styles.popover,
 * layerAnimations[placement]]`, whose second half the caller appends.
 */
export const selectorPopoverStyle: StyleArg = styles.popover;

/**
 * The system's standard menu clearance, passed to `<PopoverLayer offset>`
 * (#5003). A token cannot be read from a `.svelte` file, so it is re-exported
 * here — the arrangement `powerSearchPopoverOffset` settled. Not applied in
 * overlay mode: there the measured negative margin owns the block geometry and
 * the menu is meant to sit on the trigger, not clear it.
 */
export const selectorPopoverOffset: string = spacingVars['--spacing-1'];
