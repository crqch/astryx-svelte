import * as stylex from '@stylexjs/stylex';
import { sx, type StyleArg, type SvelteStyleAttrs } from '../../internal/sx.js';
import { touchHitAreaStyles } from '../../internal/touch-hit-area.stylex.js';
import { spacingVars } from '../../styles/tokens.stylex.js';

const styles = stylex.create({
	// Members wrap onto more rows, so each label keeps its full width.
	// Each member keeps its own surface, so each row draws its own ends.
	// A single member wider than the container truncates.
	group: {
		display: 'inline-flex',
		flexWrap: 'wrap',
		alignItems: 'center',
		gap: spacingVars['--spacing-1'],
		maxWidth: '100%'
	},
	vertical: {
		flexDirection: 'column',
		flexWrap: 'nowrap',
		alignItems: 'stretch'
	},
	// While the group tracks presses, its hit layer is the root's `::before`,
	// below its toggles, so the root is the layer's containing block.
	tracking: {
		position: 'relative'
	}
});

/** The group container styles; `vertical` stacks the buttons. `xstyle` is last. */
export function toggleButtonGroupAttrs(
	orientation: 'horizontal' | 'vertical',
	tracksPress: boolean,
	xstyle?: StyleArg
): SvelteStyleAttrs {
	return sx(
		styles.group,
		tracksPress && styles.tracking,
		tracksPress && touchHitAreaStyles.layerBelowChildren,
		orientation === 'vertical' && styles.vertical,
		xstyle
	);
}
