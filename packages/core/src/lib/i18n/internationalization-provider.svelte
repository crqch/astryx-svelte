<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { CalendarSystem } from '../utils/calendar-system.js';
	import type { Locale, MessagesByLocale, Overrides } from './types.js';

	export interface InternationalizationProviderProps {
		/**
		 * BCP 47 language tag. Examples: `'en'`, `'pt'`, `'pt-BR'`, `'zh-Hans'`.
		 *
		 * Regional tags are respected — resolving a message walks the tag from
		 * most-specific to least-specific (`pt-BR` → `pt`), then falls back to
		 * the shipped `en` catalog.
		 */
		locale: Locale;
		/**
		 * Additional shipped catalogs to make available for the selected locale.
		 * `en` is bundled with astryx and never needs to be listed here.
		 *
		 * @example
		 * ```svelte
		 * <script lang="ts">
		 *   import fr from '@astryx-sv/core/locales/fr.json';
		 * <\/script>
		 * <InternationalizationProvider locale="fr" messages={{ fr }}>
		 * ```
		 */
		messages?: MessagesByLocale;
		/**
		 * Sparse per-locale overrides applied on top of shipped defaults.
		 * Only the keys you want to override need to be listed.
		 *
		 * @example
		 * ```svelte
		 * <InternationalizationProvider
		 *   locale="fr"
		 *   overrides={{ fr: { '@astryx.pagination.next': 'Suivant' } }}>
		 * ```
		 */
		overrides?: Overrides;
		/**
		 * Explicit text-direction override. When omitted, direction is derived from
		 * `locale` via `Intl.Locale.getTextInfo()`. Pass it to force a direction —
		 * RTL layout testing under an English catalog, say — or to skip the
		 * derivation when the direction is already known.
		 */
		dir?: 'ltr' | 'rtl';
		/**
		 * The calendar system of this subtree, such as `'persian'` or `'hebrew'`.
		 * `Calendar` shows it, and Timestamp, DateInput, DateRangeInput and
		 * DateTimeInput show it too. Values stay Gregorian ISO dates. When omitted,
		 * the calendar is Gregorian: a locale never selects it, neither by its
		 * default calendar nor by a `-u-ca-` keyword. A component's own `calendar`
		 * prop takes precedence. Calendars other than `gregory`, `iso8601`,
		 * `buddhist`, `roc`, and `japanese` need `Temporal`. The context keeps the
		 * requested calendar; where `Temporal` is missing, these components show
		 * Gregorian dates and warn once in development.
		 *
		 * @example
		 * ```svelte
		 * <InternationalizationProvider locale="fa-IR" calendar="persian">
		 * ```
		 */
		calendar?: CalendarSystem;
		children: Snippet;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { devPropError } from '../utils/dev-warning.js';
	import { getLocaleDirection } from './get-locale-direction.js';
	import { InternationalizationContext } from './internationalization-context.svelte.js';
	import { resolveCalendarSystem } from './use-calendar-system.svelte.js';

	const PROVIDER_NAME = 'InternationalizationProvider';

	/**
	 * Provides locale + additional messages + overrides to all astryx components
	 * in the subtree.
	 *
	 * If a consumer never renders a provider, astryx components still work — they
	 * use the shipped `en` catalog directly.
	 */
	const {
		locale,
		messages,
		overrides,
		dir,
		calendar: calendarProp,
		children
	}: InternationalizationProviderProps = $props();

	if (process.env.NODE_ENV !== 'production' && untrack(() => locale) == null) {
		throw devPropError(
			'InternationalizationProvider',
			'locale',
			'is required: a BCP 47 language tag, for example locale="en" or locale="pt-BR".'
		);
	}

	// Upstream memoises the value object; `$derived` computes direction and
	// calendar once per prop change rather than on every `useTranslator()` read,
	// and the context getter keeps them reactive across runtime swaps.
	const direction = $derived(dir ?? getLocaleDirection(locale));
	const calendar = $derived(
		calendarProp != null ? resolveCalendarSystem(calendarProp, PROVIDER_NAME) : 'gregory'
	);

	InternationalizationContext.set(() => ({
		locale,
		direction,
		calendar,
		messages: messages ?? {},
		overrides
	}));
</script>

{@render children()}
