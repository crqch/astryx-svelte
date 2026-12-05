<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { DefinedTheme } from './define-theme.js';
	import type { ThemeMode } from './types.js';

	/**
	 * Deliberately unexported, as upstream's `interface ThemeProps` is: `Theme.tsx`
	 * declares it module-privately and `theme/index.ts` publishes no props type for
	 * it.
	 */
	interface ThemeProps {
		/** Theme from `defineTheme()`. */
		theme: DefinedTheme;
		/**
		 * Color mode. `system` takes the page's light or dark scheme: the reader's
		 * preference, unless the page or its host sets the root's scheme.
		 */
		mode?: ThemeMode;
		/** Children to render. */
		children: Snippet;
	}

	/**
	 * How many mounted `<Theme>`s are using each injected stylesheet, keyed by
	 * theme name, alongside the tag itself.
	 */
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const injectedThemes = new Map<string, { styles: HTMLStyleElement[]; count: number }>();

	const MODE_NAMES: ReadonlySet<string> = new Set(['light', 'dark', 'system']);

	function warnNotATheme(value: unknown): void {
		const got =
			typeof value === 'string'
				? `the string "${value}"`
				: value === null
					? 'null'
					: typeof value === 'object'
						? 'an object that defineTheme() did not make'
						: `a value of type ${typeof value}`;
		const fix =
			typeof value === 'string' && MODE_NAMES.has(value)
				? `To set the color mode, use mode="${value}".`
				: 'Pass a theme from defineTheme() or a theme package.';
		warnOnce(
			`theme-not-a-theme:${typeof value === 'string' ? value : value === null ? 'null' : typeof value}`,
			'Theme',
			`\`theme\` takes a theme from defineTheme(), but got ${got}. ${fix} ` +
				'Until then, this Theme applies no theme of its own.'
		);
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { NAMESPACE, dataAttr } from '../internal/naming.js';
	import {
		reducedMotionMarkProps,
		setRootReducedMotionMark
	} from '../private-attributes/reduced-motion.js';
	import { setRootScheme } from '../private-attributes/scheme.js';
	import { warnOnce } from '../utils/dev-warning.js';
	import { isDefinedTheme } from './define-theme.js';
	import { generateThemeCSS } from './generate-theme-rules.js';
	import {
		isNestedTheme,
		markThemeNested,
		setSystemSchemeContext,
		setThemeContext,
		setThemeModeContext,
		useSystemSchemeContext,
		useThemeContext,
		useThemeModeContext
	} from './theme-context.js';
	import { registerTheme } from './theme-registry.js';
	import { REDUCED_MOTION_PROPERTY, resolveMotionKnobs } from './theme-motion.js';
	import { themeWrapperAttrs } from './theme.stylex.js';
	import { useRootScheme } from './use-theme.svelte.js';

	/**
	 * Applies a theme's tokens and sets the `color-scheme` that makes
	 * `light-dark()` resolve.
	 */
	const { theme, mode = 'system', children }: ThemeProps = $props();

	const isNested = isNestedTheme();
	const parentTheme = useThemeContext();
	const parentModeCtx = useThemeModeContext();
	const aroundSchemeCtx = useSystemSchemeContext();

	const ownTheme = $derived(isDefinedTheme(theme) ? theme : null);
	const applied = $derived(ownTheme ?? parentTheme?.().theme ?? null);
	const parentMode = $derived(parentModeCtx?.().mode);
	const parentForces = $derived(parentMode === 'light' || parentMode === 'dark');
	const aroundScheme = $derived(aroundSchemeCtx ? aroundSchemeCtx() : 'root');
	const systemScheme = $derived<'root' | 'preference'>(parentForces ? 'preference' : aroundScheme);
	const forcesScheme = $derived(mode === 'light' || mode === 'dark');
	const pageScheme = useRootScheme(() => !isNested && !forcesScheme);
	const themeless = $derived(applied == null && (parentModeCtx?.().themeless ?? !isNested));

	markThemeNested();
	setSystemSchemeContext(() => systemScheme);
	setThemeModeContext(() => ({ mode, themeless }));
	if (untrack(() => isDefinedTheme(theme)) || parentTheme != null) {
		setThemeContext(() => ({ theme: applied!, mode }));
	}

	const reducesMotion = $derived(
		resolveMotionKnobs(applied?.__axes?.motion).reducedMotion === 'always'
	);

	untrack(() => {
		if (ownTheme != null) {
			registerTheme(ownTheme);
		}
	});
	$effect.pre(() => {
		if (ownTheme == null) {
			warnNotATheme(theme);
		} else {
			registerTheme(ownTheme);
		}
	});

	const uid = $props.id();

	/**
	 * Injects an unbuilt theme's CSS.
	 */
	$effect.pre(() => {
		if (ownTheme == null || ownTheme.__built) return;

		const themeName = ownTheme.name;
		const themeKey = `astryx-theme-${themeName}`;

		const release = (entry: { styles: HTMLStyleElement[]; count: number }): void => {
			entry.count -= 1;
			if (entry.count > 0) return;
			for (const style of entry.styles) style.remove();
			injectedThemes.delete(themeKey);
		};

		const existing = injectedThemes.get(themeKey);
		if (existing) {
			existing.count += 1;
			return () => release(existing);
		}

		warnOnce(
			`theme-injection:${themeName}`,
			'Theme',
			`"${themeName}" is using runtime style injection. ` +
				`For better performance, use the pre-built theme:\n\n` +
				`  import {${themeName}Theme} from '@astryx-sv/theme-${themeName}';\n` +
				`  import '@astryx-sv/theme-${themeName}/theme.css';\n\n` +
				`For custom themes, build the artifacts ahead of time rather than ` +
				`defining the theme at runtime.`
		);

		const { prose, component } = generateThemeCSS(ownTheme);

		const inject = (marker: string, layer: string, css: string): HTMLStyleElement => {
			const style = document.createElement('style');
			style.setAttribute(dataAttr(marker), themeName);
			style.setAttribute(dataAttr('id'), uid);
			style.textContent = `@layer ${layer} {\n${css}\n}`;
			document.head.appendChild(style);
			return style;
		};

		const styles: HTMLStyleElement[] = [];
		if (prose) styles.push(inject('theme-prose', 'reset', prose));
		if (component) styles.push(inject('theme', `${NAMESPACE}-theme`, component));

		const entry = { styles, count: 1 };
		injectedThemes.set(themeKey, entry);

		return () => release(entry);
	});

	/**
	 * Mirrors the root `<Theme>`'s mode, name, scheme, and reduced-motion mark
	 * onto `<html>`.
	 */
	$effect.pre(() => {
		if (isNested) return;

		const currentMode = mode;
		const themeName = applied?.name ?? null;
		const isReducedMotion = reducesMotion;
		const rootScheme = forcesScheme ? (currentMode as 'light' | 'dark') : pageScheme.current;

		if (currentMode === 'light' || currentMode === 'dark') {
			document.documentElement.setAttribute('data-theme', currentMode);
		} else {
			document.documentElement.removeAttribute('data-theme');
		}
		if (themeName == null) {
			document.documentElement.removeAttribute(dataAttr('theme'));
		} else {
			document.documentElement.setAttribute(dataAttr('theme'), themeName);
		}
		setRootScheme(document.documentElement, rootScheme);
		setRootReducedMotionMark(document.documentElement, isReducedMotion);
		if (isReducedMotion) {
			document.documentElement.style.setProperty(REDUCED_MOTION_PROPERTY, '1');
		} else {
			document.documentElement.style.removeProperty(REDUCED_MOTION_PROPERTY);
		}

		return () => {
			document.documentElement.removeAttribute('data-theme');
			document.documentElement.removeAttribute(dataAttr('theme'));
			setRootScheme(document.documentElement, null);
			setRootReducedMotionMark(document.documentElement, false);
			document.documentElement.style.removeProperty(REDUCED_MOTION_PROPERTY);
		};
	});

	const attrs = $derived(themeWrapperAttrs(mode, reducesMotion, parentForces));
</script>

<div
	{...{
		[dataAttr('theme')]: applied?.name,
		'data-theme': mode === 'system' ? undefined : mode
	}}
	{...reducedMotionMarkProps(reducesMotion)}
	class={attrs.class}
	style={attrs.style}
>
	{@render children()}
</div>
