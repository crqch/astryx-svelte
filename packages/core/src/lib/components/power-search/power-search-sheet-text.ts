import type { Locale, TranslatorFn } from '../../i18n/index.js';
import type { InternalConfig } from './use-internal-config.svelte.js';
import { formatDateAbsoluteCompact, formatFilterValue } from './format-filter-value.js';
import type { DateRelativeOperatorValue, FilterValue, OperatorValue } from './types.js';
import type { CalendarSystem } from '../../utils/calendar-system.js';

/**
 * The text a Filters row shows for a value, in the words the popover token
 * uses. Upstream 0.7.13 routes both through `formatTokenValue.ts`; this port's
 * older value formatter already answers the same shapes, with one difference
 * this wrapper closes: a date-only absolute value reads without a time even
 * when the operator is configured for date and time.
 *
 * Pass the untruncated budget: a row has no token width to respect.
 */
export function formatSheetValueText(
	config: InternalConfig,
	operatorValue: OperatorValue,
	filterValue: FilterValue,
	t: TranslatorFn,
	locale: Locale,
	timezoneID?: string,
	calendar: CalendarSystem = 'gregory'
): string | null {
	if (filterValue.type === 'empty') {
		return null;
	}
	if (
		filterValue.type === 'date_absolute' &&
		operatorValue.type === 'date_absolute' &&
		operatorValue.isDateOnly !== false
	) {
		return formatDateAbsoluteCompact(filterValue.unixSeconds, locale, calendar);
	}
	const text = formatFilterValue(
		config,
		operatorValue,
		filterValue,
		Number.MAX_SAFE_INTEGER,
		t,
		locale,
		timezoneID,
		calendar
	);
	return text === '' ? null : text;
}

export interface SheetChoiceOption {
	value: string;
	label: string;
}

const RELATIVE_DATE_UNITS = [
	{
		unit: 'day',
		amounts: [1, 3, 7, 14, 30],
		ago: '@astryx.powersearch.sheet.relativeDaysAgo',
		fromNow: '@astryx.powersearch.sheet.relativeDaysFromNow'
	},
	{
		unit: 'week',
		amounts: [1, 2, 4],
		ago: '@astryx.powersearch.sheet.relativeWeeksAgo',
		fromNow: '@astryx.powersearch.sheet.relativeWeeksFromNow'
	},
	{
		unit: 'month',
		amounts: [1, 3, 6, 12],
		ago: '@astryx.powersearch.sheet.relativeMonthsAgo',
		fromNow: '@astryx.powersearch.sheet.relativeMonthsFromNow'
	}
] as const;

/**
 * The relative-date choices an operator offers, in display order. Shared by
 * the popover's Selector and the sheet presentation's rows so both list the
 * same values. The labels are the catalog's ICU plural messages.
 */
export function buildSheetRelativeDateOptions(
	operatorValue: DateRelativeOperatorValue,
	t: TranslatorFn
): SheetChoiceOption[] {
	const result: SheetChoiceOption[] = [];
	for (const { unit, amounts, ago, fromNow } of RELATIVE_DATE_UNITS) {
		for (const amount of amounts) {
			if (operatorValue.isPastAllowed !== false) {
				result.push({
					value: `${amount}${unit[0]}_ago`,
					label: t(ago, { count: amount })
				});
			}
			if (operatorValue.isFutureAllowed !== false) {
				result.push({
					value: `${amount}${unit[0]}_from_now`,
					label: t(fromNow, { count: amount })
				});
			}
		}
	}
	return result;
}
