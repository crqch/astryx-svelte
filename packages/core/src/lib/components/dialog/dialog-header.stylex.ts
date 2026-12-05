import * as stylex from '@stylexjs/stylex';
import { sx, type StyleArg, type SvelteStyleAttrs } from '../../internal/sx.js';
import { spacingVars, sizeVars, typeScaleVars } from '../../styles/tokens.stylex.js';

// Each slot keeps its released block offset from the header row. The title
// is centred on the medium close action. The close action bleeds by
// spacing-2. A negative margin on a slot makes the row shorter than that
// slot, so a painted row (a title bar) would not contain its title. The row
// takes the most negative offset instead. Each slot takes its own offset
// less the row's, which is never negative.
const TITLE_OFFSET = '--_dialog-header-title-offset';
const END_OFFSET = '--_dialog-header-end-offset';
const ROW_OFFSET = `min(var(${TITLE_OFFSET}), var(${END_OFFSET}), 0px)`;

const styles = stylex.create({
	container: {
		display: 'flex',
		alignItems: 'flex-start',
		justifyContent: 'space-between',
		gap: spacingVars['--spacing-3'],
		// The title's centre on the close action's centre: half the medium
		// action, less its spacing-2 bleed, less half the title's line.
		[TITLE_OFFSET]: `calc(${sizeVars['--size-element-md']} / 2 - ${spacingVars['--spacing-2']} - ${typeScaleVars['--text-heading-2-size']} * ${typeScaleVars['--text-heading-2-leading']} / 2)`,
		[END_OFFSET]: '0px',
		marginBlock: ROW_OFFSET
	},
	// Compensate for the medium icon button's visual padding on the end slot.
	// Set on the row as well, whose own offset reads it.
	endBlockEdgeCompensation: {
		[END_OFFSET]: `calc(-1 * ${spacingVars['--spacing-2']})`
	},
	endInlineEdgeCompensation: {
		marginInlineEnd: `calc(-1 * ${spacingVars['--spacing-2']})`
	},
	titleWrapper: {
		display: 'flex',
		flexDirection: 'column',
		gap: spacingVars['--spacing-0'],
		flex: 1,
		minWidth: 0,
		marginBlock: `calc(var(${TITLE_OFFSET}) - ${ROW_OFFSET})`
	},
	titleFocusable: {
		outline: 'none'
	},
	actions: {
		display: 'flex',
		alignItems: 'center',
		gap: spacingVars['--spacing-2'],
		flexShrink: 0
	},
	startSlot: {
		marginBlock: `calc(0px - ${ROW_OFFSET})`
	},
	endSlot: {
		marginBlock: `calc(var(${END_OFFSET}) - ${ROW_OFFSET})`
	}
});

export function dialogHeaderContainerAttrs(compensateEndBlock = false): SvelteStyleAttrs {
	return sx(styles.container, compensateEndBlock && styles.endBlockEdgeCompensation);
}

export function dialogHeaderTitleWrapperAttrs(): SvelteStyleAttrs {
	return sx(styles.titleWrapper);
}

export function dialogHeaderStartActionsAttrs(): SvelteStyleAttrs {
	return sx(styles.actions, styles.startSlot);
}

/**
 * The actions cluster. `compensateBlock` / `compensateInline` pull the icon
 * button's padding back on each axis independently, as upstream's
 * `endContentEdgeCompensation` prop does.
 */
export function dialogHeaderActionsAttrs(
	compensateBlock: boolean,
	compensateInline: boolean
): SvelteStyleAttrs {
	return sx(
		styles.actions,
		styles.endSlot,
		compensateBlock && styles.endBlockEdgeCompensation,
		compensateInline && styles.endInlineEdgeCompensation
	);
}

/** Passed to the title `Heading` as `xstyle` — removes its focus outline. */
export const titleFocusableStyle: StyleArg = styles.titleFocusable;
