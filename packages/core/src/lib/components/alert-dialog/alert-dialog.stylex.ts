import * as stylex from '@stylexjs/stylex';
import { sx, type StyleArg, type SvelteStyleAttrs } from '../../internal/sx.js';
import {
	colorStyles,
	defaultWeightByTypeStyles,
	displayStyles,
	sizeByLevelStyles,
	sizeByTypeStyles
} from '../text/text.stylex.js';

/**
 * AlertDialog's styles, from Astryx's `AlertDialog/AlertDialog.tsx`.
 *
 * Upstream declares these inline in the component. The tracking row keeps the
 * browser from panning on the actions — Chrome on Android cancels a pointer it
 * pans, which would cancel the group's press — while the gesture host keeps an
 * author's narrower `touch-action`.
 */
const styles = stylex.create({
	trackingRow: {
		touchAction: 'pinch-zoom'
	},
	// The touch motion drives the dialog, so the theme's entrance keyframes do
	// not play. The animator promotes the dimming through this custom property
	// on the dialog. Without it, Mobile Safari keeps an unlayered backdrop's
	// animation on the main thread at its first commit.
	touchMotion: {
		animationName: 'none',
		'::backdrop': {
			willChange: 'var(--astryx-motion-will-change-backdrop, auto)'
		}
	},
	action: {
		maxWidth: '100%',
		minWidth: 0
	},
	stackedAction: {
		width: '100%'
	}
});

/** The actions row; tracking adds the browser's pan guard. */
export function alertDialogActionsXstyle(isTracking: boolean): StyleArg {
	return isTracking ? styles.trackingRow : undefined;
}

/** The touch-motion override disabling theme keyframes and promoting the backdrop. */
export function alertDialogTouchMotionXstyle(isDriving: boolean): StyleArg {
	return isDriving ? styles.touchMotion : undefined;
}

/** One action button, full width when the actions stack. */
export function alertDialogActionXstyle(isStacked: boolean): StyleArg {
	return [styles.action, isStacked && styles.stackedAction];
}

/** The `<h2>` title styles — Text's heading level-2 styling without heading theme target. */
export function alertDialogTitleAttrs(): SvelteStyleAttrs {
	return sx(colorStyles.primary, sizeByLevelStyles[2], displayStyles.block);
}

/** The `<span>` description styles — Text's secondary body styling without text theme target. */
export function alertDialogDescriptionAttrs(): SvelteStyleAttrs {
	return sx(
		colorStyles.secondary,
		sizeByTypeStyles.body,
		defaultWeightByTypeStyles.body,
		displayStyles.inline
	);
}
