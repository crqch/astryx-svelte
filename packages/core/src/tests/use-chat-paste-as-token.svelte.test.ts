/** PORTS: Chat/useChatPasteAsToken.test.tsx */

import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type {
	ChatComposerInputHandle,
	ChatComposerToken
} from '$lib/components/chat/chat-composer-input.svelte';
import type { UseChatPasteAsTokenOptions } from '$lib/components/chat/use-chat-paste-as-token.js';
import type { Locale, Overrides } from '$lib/i18n/types.js';
import UseChatPasteAsTokenProbe from './fixtures/use-chat-paste-as-token-probe.svelte';

// The hook never reads the event (it only inspects the already-extracted
// text), so a bare object stands in for the ClipboardEvent.
const pasteEvent = {} as ClipboardEvent;

function makeInputRef() {
	const insertToken = vi.fn<(token: ChatComposerToken) => string | undefined>();
	const handle: ChatComposerInputHandle = {
		insertToken,
		expandToken: vi.fn(),
		insertText: vi.fn(),
		focus: vi.fn(),
		getValue: vi.fn(() => '')
	};
	return { inputRef: () => handle, insertToken };
}

async function renderHook(
	options: UseChatPasteAsTokenOptions,
	provider?: { locale: Locale; overrides?: Overrides }
) {
	return render(UseChatPasteAsTokenProbe, {
		props: {
			options,
			locale: provider?.locale,
			overrides: provider?.overrides
		}
	});
}

/** A single-line string of exactly `n` characters. */
const chars = (n: number) => 'a'.repeat(n);

describe('useChatPasteAsToken — threshold', () => {
	it('passes the paste through when the text is shorter than the threshold', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		expect(screen.component.onPaste(pasteEvent, chars(199))).toBe(false);
		expect(insertToken).not.toHaveBeenCalled();
	});

	it('passes the paste through at exactly the default 200-character threshold', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		expect(screen.component.onPaste(pasteEvent, chars(200))).toBe(false);
		expect(insertToken).not.toHaveBeenCalled();
	});

	it('converts the paste to a token one character past the threshold', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		expect(screen.component.onPaste(pasteEvent, chars(201))).toBe(true);
		expect(insertToken).toHaveBeenCalledTimes(1);
	});

	it('honors a custom threshold on both sides of the boundary', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef, threshold: 5 });

		expect(screen.component.onPaste(pasteEvent, chars(5))).toBe(false);
		expect(insertToken).not.toHaveBeenCalled();

		expect(screen.component.onPaste(pasteEvent, chars(6))).toBe(true);
		expect(insertToken).toHaveBeenCalledTimes(1);
	});

	it('tokenizes any non-empty paste when the threshold is zero', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef, threshold: 0 });

		expect(screen.component.onPaste(pasteEvent, '')).toBe(false);
		expect(insertToken).not.toHaveBeenCalled();

		expect(screen.component.onPaste(pasteEvent, 'a')).toBe(true);
		expect(insertToken).toHaveBeenCalledTimes(1);
	});
});

describe('useChatPasteAsToken — default token', () => {
	it('labels a single-line paste with the character count only', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		screen.component.onPaste(pasteEvent, chars(240));

		expect(insertToken).toHaveBeenCalledWith({
			value: chars(240),
			label: '240 chars',
			variant: 'neutral'
		});
	});

	it('labels a multi-line paste with both the line and character counts', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		// Three lines, 302 characters (3 x 100 'a' + 2 newlines).
		const text = [chars(100), chars(100), chars(100)].join('\n');
		expect(text.length).toBe(302);

		screen.component.onPaste(pasteEvent, text);

		expect(insertToken).toHaveBeenCalledWith({
			value: text,
			label: '3 lines, 302 chars',
			variant: 'neutral'
		});
	});

	it('counts a trailing newline as an extra line', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		const text = `${chars(300)}\n`;
		screen.component.onPaste(pasteEvent, text);

		expect(insertToken).toHaveBeenCalledWith(
			expect.objectContaining({ label: '2 lines, 301 chars' })
		);
	});

	it('carries the full pasted text as the token value', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		const text = `SECRET-${chars(300)}`;
		screen.component.onPaste(pasteEvent, text);

		expect(insertToken.mock.calls[0][0].value).toBe(text);
	});
});

describe('useChatPasteAsToken — custom token factory', () => {
	it('inserts the token returned by toToken instead of the default', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const toToken = vi.fn((text: string) => ({
			value: text.toUpperCase(),
			label: 'Pasted snippet',
			variant: 'success' as const
		}));
		const screen = await renderHook({ inputRef, toToken });

		expect(screen.component.onPaste(pasteEvent, chars(201))).toBe(true);
		expect(toToken).toHaveBeenCalledWith(chars(201));
		expect(insertToken).toHaveBeenCalledWith({
			value: chars(201).toUpperCase(),
			label: 'Pasted snippet',
			variant: 'success'
		});
	});

	it('never calls toToken for a paste under the threshold', async () => {
		const { inputRef } = makeInputRef();
		const toToken = vi.fn(() => ({ value: 'x', label: 'x' }));
		const screen = await renderHook({ inputRef, toToken });

		screen.component.onPaste(pasteEvent, chars(10));

		expect(toToken).not.toHaveBeenCalled();
	});
});

describe('useChatPasteAsToken — unattached input', () => {
	it('does not throw when the input ref has not been attached yet', async () => {
		const screen = await renderHook({ inputRef: () => null });

		expect(() => screen.component.onPaste(pasteEvent, chars(201))).not.toThrow();
	});
});

describe('useChatPasteAsToken — default token label', () => {
	it('labels the token with the catalog count message', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook({ inputRef });

		screen.component.onPaste(pasteEvent, `${chars(150)}\n${chars(149)}`);
		expect(insertToken).toHaveBeenCalledWith(
			expect.objectContaining({ label: '2 lines, 300 chars' })
		);

		screen.component.onPaste(pasteEvent, chars(1234));
		expect(insertToken).toHaveBeenLastCalledWith(expect.objectContaining({ label: '1234 chars' }));
	});

	it('labels the token in the provider language', async () => {
		const { inputRef, insertToken } = makeInputRef();
		const screen = await renderHook(
			{ inputRef },
			{
				locale: 'fr',
				overrides: {
					fr: {
						'@astryx.chat.pastedText.label':
							'{lines, plural, =1 {{chars} car.} other {{lines} lignes, {chars} car.}}'
					}
				}
			}
		);

		screen.component.onPaste(pasteEvent, chars(201));
		expect(insertToken).toHaveBeenCalledWith(expect.objectContaining({ label: '201 car.' }));
	});
});
