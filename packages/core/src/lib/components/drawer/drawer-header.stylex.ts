import * as stylex from '@stylexjs/stylex';
import { sizeVars, spacingVars, typeScaleVars } from '../../styles/tokens.stylex.js';

// Each slot keeps its released block offset from the header row. The title
// is centred on the medium close action. The close action bleeds by
// spacing-2. A negative margin on a slot makes the row shorter than that
// slot, so a painted row (a title bar) would not contain its title. The row
// takes the most negative offset instead. Each slot takes its own offset
// less the row's, which is never negative.
const TITLE_OFFSET = '--_drawer-header-title-offset';
const END_OFFSET = '--_drawer-header-end-offset';
const ROW_OFFSET = `min(var(${TITLE_OFFSET}), var(${END_OFFSET}), 0px)`;

/** Ported from Astryx's `Drawer/DrawerHeader.tsx`. */
const styles = stylex.create({
	container: {
		display: 'flex',
		alignItems: 'flex-start',
		justifyContent: 'space-between',
		gap: spacingVars['--spacing-3'],
		// The title's centre on the close button's centre, as DialogHeader's.
		[TITLE_OFFSET]: `calc(${sizeVars['--size-element-md']} / 2 - ${spacingVars['--spacing-2']} - ${typeScaleVars['--text-heading-2-size']} * ${typeScaleVars['--text-heading-2-leading']} / 2)`,
		[END_OFFSET]: '0px',
		marginBlock: ROW_OFFSET
	},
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

export const drawerHeaderContainerStyle = styles.container;
export const drawerHeaderTitleWrapperStyle = styles.titleWrapper;
export const drawerHeaderActionsStyle = styles.actions;
export const drawerHeaderStartSlotStyle = styles.startSlot;
export const drawerHeaderEndSlotStyle = styles.endSlot;
export const drawerHeaderEndBlockCompensationStyle = styles.endBlockEdgeCompensation;
export const drawerHeaderEndInlineCompensationStyle = styles.endInlineEdgeCompensation;
