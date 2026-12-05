// Copyright (c) Meta Platforms, Inc. and affiliates.

import type { TranslatorFn } from '../../i18n/use-translator.svelte.js';

/**
 * The count label for pasted text: "240 chars", or "3 lines, 302 chars".
 *
 * Shared by `ChatPastedTextToken` and the default token of `useChatPasteAsToken`,
 * so the chip and the token read the same.
 */
export function formatPastedTextLabel(text: string, t: TranslatorFn): string {
	return t('@astryx.chat.pastedText.label', {
		lines: text.split('\n').length,
		chars: text.length
	});
}
