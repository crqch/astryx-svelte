import * as stylex from '@stylexjs/stylex';
import { sx, type StyleArg, type SvelteStyleAttrs } from '../../internal/sx.js';
import {
	borderVars,
	colorVars,
	fontWeightVars,
	spacingVars,
	typeScaleVars
} from '../../styles/tokens.stylex.js';
import { containerEdgeStyles, headerOverflowStyles, overflowStyles } from './table.stylex.js';
import { mergeXStyle } from './table-cell-styles.js';
import type { TableContextValue } from './table-context.svelte.js';

/**
 * Ported from the styles declared in Astryx's `Table/TableHeaderCell.tsx`.
 *
 * Group names are upstream's so the class oracle needs no renames.
 */

// The end padding is also the room header content may grow into before its
// label wraps or truncates (BaseTable, sort plugin). The last column takes the
// container edge inset.
const densityStyles = stylex.create({
	compact: {
		paddingBlock: spacingVars['--spacing-1'],
		'--_table-header-inline': spacingVars['--spacing-2'],
		paddingInline: 'var(--_table-header-inline)',
		'--_table-header-end-room': 'var(--_table-edge-inline-end, var(--_table-header-inline))',
		fontSize: typeScaleVars['--text-label-size'],
		lineHeight: typeScaleVars['--text-label-leading'],
		boxSizing: 'border-box'
	},
	balanced: {
		paddingBlock: spacingVars['--spacing-2'],
		'--_table-header-inline': spacingVars['--spacing-3'],
		paddingInline: 'var(--_table-header-inline)',
		'--_table-header-end-room': 'var(--_table-edge-inline-end, var(--_table-header-inline))',
		fontSize: typeScaleVars['--text-label-size'],
		lineHeight: typeScaleVars['--text-label-leading'],
		boxSizing: 'border-box'
	},
	spacious: {
		paddingBlock: spacingVars['--spacing-3'],
		'--_table-header-inline': spacingVars['--spacing-4'],
		paddingInline: 'var(--_table-header-inline)',
		'--_table-header-end-room': 'var(--_table-edge-inline-end, var(--_table-header-inline))',
		fontSize: typeScaleVars['--text-label-size'],
		lineHeight: typeScaleVars['--text-label-leading'],
		boxSizing: 'border-box'
	}
});

const headerStyles = stylex.create({
	cell: {
		fontWeight: fontWeightVars['--font-weight-semibold'],
		color: colorVars['--color-text-secondary'],
		textAlign: 'start'
	}
});

const headerDividerStyles = stylex.create({
	cell: {
		// For a pinned header cell's own divider to match (plugins/stickyColumns).
		'--_table-row-divider-width': borderVars['--border-width'],
		borderBottomWidth: borderVars['--border-width'],
		borderBottomStyle: 'solid',
		borderBottomColor: colorVars['--color-border']
	}
});

const headerTriggerStyles = stylex.create({
	unpositioned: {
		position: 'static'
	}
});

// Holds the context menu's cursor anchor in place of its unpositioned
// trigger, so the menu still scrolls with the table. A plugin's own position,
// such as a sticky column, wins.
const headerMenuCellStyles = stylex.create({
	cell: {
		position: 'relative'
	}
});

const dividerColumnStyles = stylex.create({
	cell: {
		borderInlineEndWidth: {
			default: borderVars['--border-width'],
			':last-child': '0'
		},
		borderInlineEndStyle: 'solid',
		borderInlineEndColor: colorVars['--color-border']
	}
});

/**
 * The `<th>` itself.
 *
 * Header cells always get the bottom divider (it separates header from body).
 * When used standalone (no table context) the cell renders plain, with no
 * density or divider styles — upstream's unstyled branch.
 */
export function tableHeaderCellAttrs(
	ctx: TableContextValue | null,
	xstyle: StyleArg | StyleArg[] | undefined,
	hasContextMenu = false
): SvelteStyleAttrs {
	const truncates = ctx?.textOverflow === 'truncate';
	const cellStyles: StyleArg[] = [];
	if (ctx) {
		cellStyles.push(
			headerStyles.cell,
			densityStyles[ctx.density],
			headerDividerStyles.cell,
			truncates ? overflowStyles.cell : headerOverflowStyles.cell,
			containerEdgeStyles[ctx.density]
		);
		// Column dividers come from the shared builder (column axis only).
		if (ctx.dividers === 'columns' || ctx.dividers === 'grid') {
			cellStyles.push(dividerColumnStyles.cell);
		}
		if (hasContextMenu) {
			cellStyles.push(headerMenuCellStyles.cell);
		}
	}

	return sx(...mergeXStyle(cellStyles, xstyle));
}

/**
 * Inside a Table the context-menu trigger wrapper stays unpositioned, so a
 * header plugin's overlay, such as a resize boundary, positions against the
 * cell and sits on its edge.
 */
export function tableHeaderTriggerXstyle(
	ctx: TableContextValue | null,
	hasContextMenu: boolean
): StyleArg | undefined {
	return ctx && hasContextMenu ? headerTriggerStyles.unpositioned : undefined;
}
