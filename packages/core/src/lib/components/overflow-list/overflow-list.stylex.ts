import * as stylex from '@stylexjs/stylex';
import type { OverflowInlineBounds } from '../../hooks/use-overflow.svelte.js';
import { sx, type StyleArg, type SvelteStyleAttrs } from '../../internal/sx.js';
import type { SpacingStep } from '../../internal/types.js';
import { spacingVars } from '../../styles/tokens.stylex.js';

const styles = stylex.create({
	container: {
		display: 'flex',
		alignItems: 'center',
		overflow: 'hidden',
		whiteSpace: 'nowrap',
		minWidth: 0
	},
	containerMultiRow: {
		display: 'flex',
		flexWrap: 'wrap',
		alignContent: 'flex-start',
		overflow: 'hidden',
		whiteSpace: 'normal',
		minWidth: 0
	},
	fillParent: {
		width: '100%'
	},
	measureContainer: {
		position: 'absolute',
		visibility: 'hidden',
		height: 0,
		overflow: 'hidden',
		display: 'flex',
		alignItems: 'center',
		whiteSpace: 'nowrap',
		pointerEvents: 'none'
	},
	measureIndicator: {
		display: 'inline-flex'
	}
});

// A single-row list's own inline sizes. Its minimum is its fully folded
// width, so its indicator stays whole; the minimum is never wider than the
// unfolded items. In a flex row, where its width would follow its folded
// content, its width is its unfolded items at most the row's width: the row
// shrinks it toward its minimum, it folds to the width it gets, and it grows
// back when room returns, folding before any sibling shrinks. Elsewhere its
// width stays automatic (the full line in a block parent). A caller's width,
// max-width, or flex basis replaces these.
const inlineSizes = stylex.create({
	floor: (minWidth: number) => ({ minWidth: `${minWidth}px` }),
	preferred: (width: number) => ({
		width: `${width}px`,
		maxWidth: '100%',
		// The list gives up its width before its siblings give up any: its
		// shrink factor dwarfs theirs, so a sibling shrinks by less than a
		// layout unit until the list reaches its minimum.
		flexShrink: 1_000_000
	})
});

/**
 * The bounded height of a multi-row list: `maxRows` rows of the measured row
 * height, plus the gaps between them.
 */
const multiRowHeight = stylex.create({
	height: (maxRows: number, rowHeight: number, gap: string) => ({
		maxHeight: `calc(${rowHeight}px * ${maxRows} + ${gap} * ${maxRows - 1})`
	})
});

const gapStyles = stylex.create({
	0: { gap: spacingVars['--spacing-0'] },
	0.5: { gap: spacingVars['--spacing-0-5'] },
	1: { gap: spacingVars['--spacing-1'] },
	1.5: { gap: spacingVars['--spacing-1-5'] },
	2: { gap: spacingVars['--spacing-2'] },
	3: { gap: spacingVars['--spacing-3'] },
	4: { gap: spacingVars['--spacing-4'] },
	5: { gap: spacingVars['--spacing-5'] },
	6: { gap: spacingVars['--spacing-6'] },
	8: { gap: spacingVars['--spacing-8'] },
	10: { gap: spacingVars['--spacing-10'] }
});

/** The spacing token for each gap step, as a CSS value. */
export const gapTokens: Record<SpacingStep, string> = {
	0: spacingVars['--spacing-0'],
	0.5: spacingVars['--spacing-0-5'],
	1: spacingVars['--spacing-1'],
	1.5: spacingVars['--spacing-1-5'],
	2: spacingVars['--spacing-2'],
	3: spacingVars['--spacing-3'],
	4: spacingVars['--spacing-4'],
	5: spacingVars['--spacing-5'],
	6: spacingVars['--spacing-6'],
	8: spacingVars['--spacing-8'],
	10: spacingVars['--spacing-10']
};

export interface OverflowListContainerOptions {
	gap: SpacingStep;
	/** `observeParent && hasOverflow` — grows the list to fill its parent. */
	fillParent: boolean;
	/** `maxRows != null && maxRows > 1` — switches the container to wrapping. */
	isMultiRow: boolean;
	/** The configured row cap, used to bound the container's height. */
	maxRows?: number;
	/** The measured row height in pixels; 0 until the first measurement lands. */
	rowHeight: number;
	/** Measured single-row inline bounds from `useOverflowInternal`. */
	inlineBounds: OverflowInlineBounds;
	xstyle?: StyleArg;
}

/** The visible container. `xstyle` is threaded last so an override replaces. */
export function overflowListContainerAttrs({
	gap,
	fillParent,
	isMultiRow,
	maxRows,
	rowHeight,
	inlineBounds,
	xstyle
}: OverflowListContainerOptions): SvelteStyleAttrs {
	return sx(
		isMultiRow ? styles.containerMultiRow : styles.container,
		gapStyles[gap],
		isMultiRow &&
			rowHeight > 0 &&
			maxRows != null &&
			multiRowHeight.height(maxRows, rowHeight, gapTokens[gap]),
		!isMultiRow &&
			inlineBounds.rendered > 0 &&
			inlineSizes.floor(
				Math.min(inlineBounds.collapsed, inlineBounds.rendered) + inlineBounds.chrome
			),
		!isMultiRow &&
			inlineBounds.inFlexRow &&
			inlineBounds.rendered > 0 &&
			inlineSizes.preferred(inlineBounds.rendered + inlineBounds.chrome),
		fillParent && styles.fillParent,
		xstyle
	);
}

/** The hidden measurement container — holds every item plus the indicator. */
export function overflowListMeasureAttrs(gap: SpacingStep): SvelteStyleAttrs {
	return sx(styles.measureContainer, gapStyles[gap]);
}

/** The wrapper around the measured overflow indicator. */
export function overflowListMeasureIndicatorAttrs(): SvelteStyleAttrs {
	return sx(styles.measureIndicator);
}
