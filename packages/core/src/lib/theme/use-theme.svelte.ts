import { useMediaQuery } from '../hooks/use-media-query.svelte.js';
import { dataAttr } from '../internal/naming.js';
import { watchMediaQuery } from '../utils/coarse-pointer.js';
import { sharedState } from '../utils/shared-realm.js';
import { useSystemSchemeContext, useThemeContext, useThemeModeContext } from './theme-context.js';
import { getRegisteredTheme } from './theme-registry.js';
import { resolveThemeTokens } from './tokens.js';
import type { DefinedTheme } from './define-theme.js';

/**
 * Ported from Astryx's `src/theme/useTheme.ts`.
 *
 * Gives synchronous access to theme token values resolved for the current
 * colour mode — for canvas, SVG and data-viz consumers that need concrete
 * values rather than `var()` references.
 */

/** Resolved theme data returned by `useTheme`. */
export interface UseThemeReturn {
	/**
	 * Theme name — the nearest `<Theme>`'s, or the root one's via
	 * `<html data-astryx-theme>`, or `'default'` when neither names a theme the
	 * registry knows.
	 */
	readonly name: string;
	/** Resolved effective mode — never `'system'`. */
	readonly mode: 'light' | 'dark';
	/**
	 * Resolve a token to its raw CSS value for the current colour mode.
	 */
	token: (name: string) => string;
	/**
	 * Every token resolved for the current colour mode: the defaults merged with
	 * the theme's overrides, with `light-dark()` values reduced to one side.
	 */
	readonly tokens: Record<string, string>;
}

// =============================================================================
// Shared root-attribute & root-scheme observers
// =============================================================================

// eslint-disable-next-line svelte/prefer-svelte-reactivity
const rootModeAttrListeners = new Set<() => void>();
let rootModeAttrObserver: MutationObserver | null = null;

function readRootModeAttr(): 'light' | 'dark' | null {
	if (typeof document === 'undefined') {
		return null;
	}
	const attr = document.documentElement.getAttribute('data-theme');
	return attr === 'light' || attr === 'dark' ? attr : null;
}

function subscribeRootModeAttr(onChange: () => void): () => void {
	rootModeAttrListeners.add(onChange);

	if (rootModeAttrListeners.size === 1 && typeof MutationObserver !== 'undefined') {
		rootModeAttrObserver = new MutationObserver(() => {
			for (const listener of rootModeAttrListeners) {
				listener();
			}
		});
		rootModeAttrObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme']
		});
	}

	return () => {
		rootModeAttrListeners.delete(onChange);
		if (rootModeAttrListeners.size === 0 && rootModeAttrObserver) {
			rootModeAttrObserver.disconnect();
			rootModeAttrObserver = null;
		}
	};
}

function useRootModeAttr(skip: () => boolean): { readonly current: 'light' | 'dark' | null } {
	let rootAttrMode = $state<'light' | 'dark' | null>(null);

	$effect.pre(() => {
		if (skip()) return;

		const sync = (): void => {
			rootAttrMode = readRootModeAttr();
		};
		sync();
		return subscribeRootModeAttr(sync);
	});

	return {
		get current(): 'light' | 'dark' | null {
			return skip() ? null : rootAttrMode;
		}
	};
}

// eslint-disable-next-line svelte/prefer-svelte-reactivity
const rootNameAttrListeners = new Set<() => void>();
let rootNameAttrObserver: MutationObserver | null = null;

function readRootThemeNameAttr(): string | null {
	if (typeof document === 'undefined') {
		return null;
	}
	return document.documentElement.getAttribute(dataAttr('theme'));
}

function subscribeRootNameAttr(onChange: () => void): () => void {
	rootNameAttrListeners.add(onChange);

	if (rootNameAttrListeners.size === 1 && typeof MutationObserver !== 'undefined') {
		rootNameAttrObserver = new MutationObserver(() => {
			for (const listener of rootNameAttrListeners) {
				listener();
			}
		});
		rootNameAttrObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: [dataAttr('theme')]
		});
	}

	return () => {
		rootNameAttrListeners.delete(onChange);
		if (rootNameAttrListeners.size === 0 && rootNameAttrObserver) {
			rootNameAttrObserver.disconnect();
			rootNameAttrObserver = null;
		}
	};
}

function useRootThemeNameAttr(skip: () => boolean): { readonly current: string | null } {
	let rootAttrName = $state<string | null>(null);

	$effect.pre(() => {
		if (skip()) return;

		const sync = (): void => {
			rootAttrName = readRootThemeNameAttr();
		};
		sync();
		return subscribeRootNameAttr(sync);
	});

	return {
		get current(): string | null {
			return skip() ? null : rootAttrName;
		}
	};
}

const rootScheme = sharedState(
	'theme/use-theme/root-scheme',
	1,
	(): { listeners: Set<() => void>; stop: (() => void) | null } => ({
		listeners: new Set(),
		stop: null
	})
);

const STYLE_NODES = 'style, link[rel~="stylesheet"]';
const SCHEME_META = 'meta[name="color-scheme" i]';

function oneScheme(schemes: string): 'light' | 'dark' | null | undefined {
	const names = schemes.toLowerCase().split(/\s+/);
	const light = names.includes('light');
	const dark = names.includes('dark');
	if (light && dark) {
		return null;
	}
	if (light || dark) {
		return dark ? 'dark' : 'light';
	}
	return undefined;
}

function getRootSchemeSnapshot(): 'light' | 'dark' | null {
	if (typeof window === 'undefined' || typeof document === 'undefined') {
		return null;
	}
	const declared: string | undefined = window.getComputedStyle(
		document.documentElement
	).colorScheme;
	if (declared == null || declared === '') {
		return null;
	}
	if (declared !== 'normal') {
		return oneScheme(declared) ?? null;
	}
	for (const meta of document.querySelectorAll(SCHEME_META)) {
		const content = meta.getAttribute('content') ?? '';
		const fromMeta = oneScheme(content);
		if (fromMeta !== undefined) {
			return fromMeta;
		}
		if (/(^|\s)normal(\s|$)/i.test(content)) {
			return 'light';
		}
	}
	return 'light';
}

function changesRootScheme(records: MutationRecord[]): boolean {
	return records.some((record) => {
		const target = record.target;
		if (target === document.documentElement) {
			return true;
		}
		const element = target instanceof Element ? target : target.parentElement;
		if (element?.closest('style') != null) {
			return true;
		}
		if (record.type === 'attributes') {
			return element?.matches('link, style, meta') === true;
		}
		const watched = `${STYLE_NODES}, ${SCHEME_META}`;
		return [...record.addedNodes, ...record.removedNodes].some(
			(node) =>
				node instanceof Element && (node.matches(watched) || node.querySelector(watched) != null)
		);
	});
}

function notifyRootSchemeChange(): void {
	for (const listener of rootScheme.listeners) {
		listener();
	}
}

function notifyRootSchemeListeners(records: MutationRecord[]): void {
	if (changesRootScheme(records)) {
		notifyRootSchemeChange();
	}
}

function onStylesheetLoad(event: Event): void {
	if (event.target instanceof HTMLLinkElement) {
		notifyRootSchemeChange();
	}
}

function subscribeRootScheme(onStoreChange: () => void): () => void {
	rootScheme.listeners.add(onStoreChange);
	if (rootScheme.listeners.size === 1 && typeof MutationObserver !== 'undefined') {
		const observer = new MutationObserver(notifyRootSchemeListeners);
		observer.observe(document.documentElement, { attributes: true });
		if (document.head) {
			observer.observe(document.head, {
				childList: true,
				subtree: true,
				characterData: true,
				attributes: true,
				attributeFilter: ['href', 'media', 'disabled', 'rel', 'name', 'content']
			});
		}
		document.addEventListener('load', onStylesheetLoad, true);
		const stopPreference = watchMediaQuery(
			window,
			'(prefers-color-scheme: dark)',
			notifyRootSchemeChange
		);
		rootScheme.stop = () => {
			observer.disconnect();
			document.removeEventListener('load', onStylesheetLoad, true);
			stopPreference();
		};
	}
	return () => {
		rootScheme.listeners.delete(onStoreChange);
		if (rootScheme.listeners.size === 0 && rootScheme.stop != null) {
			rootScheme.stop();
			rootScheme.stop = null;
		}
	};
}

/**
 * The one scheme the page draws in (the root's, else its color-scheme meta,
 * else light), or null when the reader's preference decides. With `watch`
 * false it reads nothing and subscribes to nothing.
 *
 * @internal
 */
export function useRootScheme(watch: () => boolean): {
	readonly current: 'light' | 'dark' | null;
} {
	let scheme = $state<'light' | 'dark' | null>(null);

	$effect.pre(() => {
		if (!watch()) return;

		const sync = (): void => {
			scheme = getRootSchemeSnapshot();
		};
		sync();
		return subscribeRootScheme(sync);
	});

	return {
		get current(): 'light' | 'dark' | null {
			return watch() ? scheme : null;
		}
	};
}

/** The live theme name returned by `useThemeName`. */
export interface UseThemeNameReturn {
	/** The nearest theme's name, or `null` when nothing names one. */
	readonly current: string | null;
}

/**
 * The nearest active Astryx theme's *name*.
 */
export function useThemeName(): UseThemeNameReturn {
	const themeContext = useThemeContext();
	const themeModeCtx = useThemeModeContext();
	const rootThemeName = useRootThemeNameAttr(
		() => themeContext != null || themeModeCtx?.().themeless === true
	);

	return {
		get current(): string | null {
			return themeContext?.().theme.name ?? rootThemeName.current;
		}
	};
}

export function useTheme(): UseThemeReturn {
	const themeContext = useThemeContext();
	const nearestModeCtx = useThemeModeContext();
	const systemSchemeCtx = useSystemSchemeContext();
	const prefersDark = useMediaQuery(() => '(prefers-color-scheme: dark)');

	const rootAttrMode = useRootModeAttr(() => themeContext != null || nearestModeCtx != null);
	const rootThemeName = useRootThemeNameAttr(
		() => themeContext != null || nearestModeCtx?.().themeless === true
	);

	const rawMode = $derived(
		themeContext?.().mode ?? nearestModeCtx?.().mode ?? rootAttrMode.current ?? 'system'
	);
	const forced = $derived(rawMode === 'light' || rawMode === 'dark');
	const systemScheme = $derived(systemSchemeCtx ? systemSchemeCtx() : 'root');
	const rootSchemeState = useRootScheme(() => !forced && systemScheme === 'root');
	const effectiveMode = $derived<'light' | 'dark'>(
		rawMode === 'light' || rawMode === 'dark'
			? rawMode
			: (rootSchemeState.current ?? (prefersDark.matches ? 'dark' : 'light'))
	);

	const theme = $derived<DefinedTheme | null>(
		themeContext?.().theme ?? getRegisteredTheme(rootThemeName.current)
	);
	const tokens = $derived(resolveThemeTokens(theme, { mode: effectiveMode }));

	return {
		get name(): string {
			return theme?.name ?? 'default';
		},
		get mode(): 'light' | 'dark' {
			return effectiveMode;
		},
		token: (name: string): string => tokens[name] ?? '',
		get tokens(): Record<string, string> {
			return tokens;
		}
	};
}
