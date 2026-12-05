/**
 * Ported from Astryx's `hooks/useAutoMediaMode.ts`.
 *
 * Picks the media context a surface wants by measuring what the browser
 * actually painted, rather than trusting a token's name.
 *
 * The bug it exists for: `--color-background-inverted` is not required to be
 * inverted. A theme can define it as a pale grey, and a hardcoded `mode="dark"`
 * then paints white text on it at 1.25:1. Because the surface colour is a
 * runtime value and the mode is a compile-time guess, no amount of care in the
 * component can catch that.
 *
 * The answer can also be `'off'`: when the surface's own ambient text already
 * reads on it, the surface is not effectively inverted and does not want a
 * media context. Upstream verified in Chromium that this loses nothing on a
 * surface that is chromatic but legible — the dark-mode error toast renders
 * identically either way, because a dark page already resolves those tokens to
 * the values the media context would install.
 *
 * INTERNAL, exactly as upstream's is: `hooks/index.ts` names it on neither
 * side, because `MediaTheme mode="auto"` is the supported surface for this
 * behaviour. Sibling to `useImageMode`, which answers the same question for
 * images.
 *
 * ## Translations
 *
 * - **The ref and the enabled flag arrive as getters**, per this port's hook
 *   convention, and the answer comes back on a live object rather than as a
 *   bare value — Svelte has no re-render to recompute a returned primitive.
 * - **`useIsomorphicLayoutEffect` is a plain `$effect`** (`port/research/06`
 *   records the module as obviated): it exists upstream only to dodge React's
 *   SSR warning about `useLayoutEffect`, and effects do not run during SSR in
 *   Svelte at all. `$effect` rather than `$effect.pre`, because the measurement
 *   needs the element written to the DOM and its ancestors' styles applied.
 * - **Upstream's deliberately absent dependency array has no counterpart.**
 *   React re-runs the measurement on every render because a surface's colour is
 *   a painted value no dependency could name; a Svelte effect re-runs only when
 *   a signal it read has changed. What is trackable here — the element, the
 *   enabled flag, and the resolved theme tokens — is tracked, and the `last`
 *   memo below still skips the expensive half when nothing moved. The residue
 *   (an ancestor's inline background changing with no theme change) is recorded
 *   in `port/debts.md`.
 *
 * @example
 * ```ts
 * // Inside MediaTheme; see its `mode="auto"`.
 * const detected = useAutoMediaMode(
 * 	() => element,
 * 	() => mode === 'auto'
 * );
 * ```
 */

import { formatColor, parseColor, type RGBA } from '../utils/color.js';
import { compositeOver } from '../theme/contrast.js';
import { useTheme } from '../theme/use-theme.svelte.js';
import { pickMediaMode, type DetectedMediaMode, type MediaSidePicker } from './media-side.js';

export { pickMediaMode, type DetectedMediaMode };

/** The live answer `useAutoMediaMode` hands back. */
export interface AutoMediaModeState {
	/** The detected context, or `null` while it is not (yet) measurable. */
	readonly current: DetectedMediaMode | null;
}

/**
 * Resolve token references to the colors they actually paint, by reading them
 * back off a hidden probe.
 *
 * A custom property cannot simply be read: `getPropertyValue` returns the
 * token's *specified* text, and Astryx tokens are `light-dark(a, b)` pairs that
 * resolve only once used in a real property. The probe assigns each token to
 * `color` and reads the computed value back, which the browser has resolved
 * against the host's own color-scheme and any overrides.
 *
 * `display: none` keeps the probe out of layout — computed color still resolves
 * — so this costs a style recalc and no reflow.
 */
function resolvePaintedColors(host: HTMLElement, tokens: ReadonlyArray<string>): (RGBA | null)[] {
	const probe = document.createElement('span');
	probe.style.display = 'none';
	host.appendChild(probe);
	try {
		return tokens.map((token) => {
			probe.style.color = `var(${token})`;
			return parseColor(getComputedStyle(probe).color);
		});
	} finally {
		probe.remove();
	}
}

/**
 * The color actually behind an element: its own background if opaque, otherwise
 * its translucent layers composited down onto the first opaque ancestor.
 *
 * Returns null when the paint is not knowable from CSS:
 * - a `background-image` (gradient, photo, video poster) anywhere in the chain —
 *   its pixels need sampling, which is `useImageMode`'s job and needs CORS
 *   access the stylesheet cannot give us;
 * - no opaque layer at all, where the paint is the browser canvas.
 */
function resolveBackdrop(element: HTMLElement): RGBA | null {
	const layers: RGBA[] = [];
	let node: HTMLElement | null = element;

	while (node !== null) {
		const style = getComputedStyle(node);
		if (style.backgroundImage !== 'none') {
			return null;
		}
		const color = parseColor(style.backgroundColor);
		if (color !== null && color.a > 0) {
			layers.push(color);
			if (color.a >= 1) {
				break;
			}
		}
		node = node.parentElement;
	}

	const base = layers.pop();
	if (base === undefined || base.a < 1) {
		return null;
	}
	// layers is now top-first; composite downward so the topmost lands last.
	return layers.reduceRight((backdrop, layer) => compositeOver(layer, backdrop), base);
}

/**
 * Detect the media context for the element's surroundings.
 *
 * Measures the element's PARENT, never the element itself.
 */
export function useAutoMediaMode(
	element: () => HTMLElement | null,
	isEnabled: () => boolean
): AutoMediaModeState {
	return useMeasuredMediaMode(() => element()?.parentElement ?? null, isEnabled, pickMediaMode);
}

/**
 * Detect the media side for the surface `element` paints itself, by `pick`.
 * Returns null until a measurement succeeds, as useAutoMediaMode does.
 */
export function useSurfaceMediaMode(
	element: () => HTMLElement | null,
	isEnabled: () => boolean,
	pick: MediaSidePicker
): AutoMediaModeState {
	return useMeasuredMediaMode(element, isEnabled, pick);
}

function useMeasuredMediaMode(
	surfaceOf: () => HTMLElement | null,
	isEnabled: () => boolean,
	pick: MediaSidePicker
): AutoMediaModeState {
	let detected = $state<DetectedMediaMode | null>(null);
	// `tokens` is a stable reference unless the theme or colour mode changes —
	// upstream's `useMemo`, here a `$derived` inside `useTheme()`.
	const theme = useTheme();
	// A plain local, not `$state`: this is upstream's `lastRef`, a memo the
	// effect keeps for itself. Nothing renders from it.
	let last: { background: string; tokens: unknown } | null = null;

	$effect(() => {
		const enabled = isEnabled();
		const surface = surfaceOf();
		const tokens = theme.tokens;
		if (!enabled || surface === null) {
			return;
		}

		const background = resolveBackdrop(surface);
		if (background === null) {
			return;
		}

		// The backdrop walk above is a couple of `getComputedStyle` reads; the
		// probe below appends a node and forces another style resolution. Skip it
		// when neither the painted backdrop nor the theme has moved, which is the
		// overwhelmingly common re-run.
		const backgroundKey = formatColor(background);
		if (last !== null && last.background === backgroundKey && last.tokens === tokens) {
			return;
		}
		last = { background: backgroundKey, tokens };

		const [ambient, onDark, onLight] = resolvePaintedColors(surface, [
			'--color-text-primary',
			'--color-on-dark',
			'--color-on-light'
		]);
		const next = pick(background, ambient, onDark, onLight);
		if (next === null) {
			return;
		}
		detected = next;
	});

	return {
		get current(): DetectedMediaMode | null {
			// A disabled hook must not answer with a value measured while it was on.
			return isEnabled() ? detected : null;
		}
	};
}
