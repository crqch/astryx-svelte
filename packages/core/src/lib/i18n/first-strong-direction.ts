/**
 * Ported from Astryx's `i18n/firstStrongDirection.ts`.
 *
 * The direction of the first strongly directional character in a string, or
 * null when it has none. Server-safe: it reads no context.
 */

// Each expression with a Unicode property escape is built at runtime: a
// source build may rewrite a regular expression literal with one.

/**
 * The strongly right-to-left characters of the Unicode Bidirectional
 * Algorithm: Bidi_Class `R` and `AL`.
 */
const STRONG_RTL = new RegExp(
	String.raw`[\p{Script=Adlam}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Mandaic}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Syriac}\p{Script=Thaana}\u061B\u061C\u061F\u0640\u200F\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]`,
	'u'
);

/**
 * The characters the scan passes over: Bidi_Class `AN`, `EN`, `ET` and
 * `ON`, none of which decides a direction.
 */
const WEAK_NUMBER_OR_NEUTRAL =
	/[0-9\u0600-\u0605\u0609\u060A\u0660-\u0669\u066A-\u066C\u06DD\u06F0-\u06F9\u0890\u0891\u08E2\uFF10-\uFF19\u{1091F}\u{10B39}-\u{10B3F}\u{10D30}-\u{10D39}\u{10D40}-\u{10D49}\u{10D6E}\u{10E60}-\u{10E7E}\u{10ED0}-\u{10ED8}\u{1CCF0}-\u{1CCF9}\u{1D7CE}-\u{1D7FF}\u{1EEF0}\u{1EEF1}\u{1FBF0}-\u{1FBF9}]/u;

/**
 * Bidi_Class `L`: every other letter, the letter numbers, the left-to-right
 * mark, and the decimal digits.
 */
const STRONG_LTR = new RegExp(String.raw`[\p{Letter}\p{Nl}\p{Nd}\u200E]`, 'u');

/** Bidi_Class `NSM`: a combining mark takes the direction of its base. */
const COMBINING_MARK = new RegExp(String.raw`\p{Mark}`, 'u');

/** Whether the text holds a strongly right-to-left character anywhere. */
export function hasStrongRightToLeft(text: string): boolean {
	for (const character of text) {
		if (STRONG_RTL.test(character)) {
			return true;
		}
	}
	return false;
}

/**
 * Approximates rules P2 and P3 of the Unicode Bidirectional Algorithm from
 * script and category: the direction of the first strongly directional
 * character, or null when there is none. It does not skip isolated runs. The
 * loop reads whole code points, so a surrogate pair counts as one character.
 */
export function firstStrongDirection(text: string): 'ltr' | 'rtl' | null {
	for (const character of text) {
		if (COMBINING_MARK.test(character) || WEAK_NUMBER_OR_NEUTRAL.test(character)) {
			continue;
		}
		if (STRONG_RTL.test(character)) {
			return 'rtl';
		}
		if (STRONG_LTR.test(character)) {
			return 'ltr';
		}
	}
	return null;
}
