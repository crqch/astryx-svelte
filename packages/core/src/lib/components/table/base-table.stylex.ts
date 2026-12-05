import * as stylex from '@stylexjs/stylex';
import { sx, type StyleArg, type SvelteStyleAttrs } from '../../internal/sx.js';
import { spacingVars } from '../../styles/tokens.stylex.js';

/**
 * Ported from the styles declared in Astryx's `Table/BaseTable.tsx`.
 *
 * Group name is upstream's (`styles`) so the class oracle needs no rename.
 */
const styles = stylex.create({
	table: {
		width: '100%',
		borderCollapse: 'collapse',
		borderSpacing: '0',
		tableLayout: 'fixed',
		// Fixed layout sets the columns, so a wrap cell's long token may break at
		// any letter to stay inside its cell, flex rows inside the cell included.
		// Only wrap cells read this (`wrapStyles`); panel and empty rows do not.
		'--_table-cell-word-break': 'break-word',
		// A heading wraps like the body cells (`headerOverflowStyles`). Set here
		// too, so a table nested in a children-mode table does not inherit nowrap.
		'--_table-header-white-space': 'normal'
	},
	tableAutoLayout: {
		tableLayout: 'auto',
		// Automatic layout sizes each column from its longest word. A word-break
		// inherited from an ancestor, such as a chat bubble, would shrink that
		// word to one letter, so the table sets its own.
		wordBreak: 'normal',
		'--_table-cell-word-break': 'normal',
		// Each column grows to keep its heading on one line.
		'--_table-header-white-space': 'nowrap'
	},
	/**
	 * Inline flex row that keeps the header label and any "after" slot content
	 * (sort icons, filter buttons, etc.) on the same line with a small gap.
	 * Applied only when `after` is present so plain cells are unaffected.
	 */
	headerLabelRow: {
		display: 'inline-flex',
		alignItems: 'center',
		gap: spacingVars['--spacing-1'],
		minWidth: 0,
		// The row may use the header cell's inline-end padding, but not cross the
		// cell's edge.
		maxWidth: 'calc(100% + var(--_table-header-end-room, 0px))'
	},
	// The label gives up width first, so the "after" controls stay inside the
	// cell and can be reached when the column is narrow. The row already took
	// the cell's end room, so the label's content gets none.
	headerLabel: {
		'--_table-header-end-room': '0px',
		minWidth: 0,
		overflow: 'hidden',
		textOverflow: 'ellipsis'
	}
});

/**
 * The `xstyle` seed for the `<table>` plugin pipeline. Children mode adds
 * `tableLayout: auto`, because a compositional table has no column definitions
 * to size a fixed layout from.
 */
export function baseTableSeedXstyle(hasChildren: boolean): StyleArg[] {
	return hasChildren ? [styles.table, styles.tableAutoLayout] : [styles.table];
}

/** The finished `<table>` attributes, after the plugin pipeline. */
export function baseTableAttrs(pipelineXstyle: StyleArg[], xstyle: StyleArg): SvelteStyleAttrs {
	return sx(...pipelineXstyle, xstyle);
}

/** The inline-flex row wrapping a header label and its `after` slot. */
export function headerLabelRowAttrs(): SvelteStyleAttrs {
	return sx(styles.headerLabelRow);
}

/** The label span inside `headerLabelRow` so `after` controls keep their room. */
export function headerLabelAttrs(): SvelteStyleAttrs {
	return sx(styles.headerLabel);
}
