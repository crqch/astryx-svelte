/** PORTS: Chat/Chat.missingProps.test.tsx */

import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import ChatToolCalls from '$lib/components/chat/chat-tool-calls.svelte';
import ChatDictationButton from '$lib/components/chat/chat-dictation-button.svelte';

/**
 * Ported from Astryx's `Chat/Chat.missingProps.test.tsx` (dev-mode guard).
 *
 * Production-bundle tree-shaking (`NODE_ENV='production'` + esbuild bundle
 * check) is React/tsup-specific; here we verify that rendering either
 * component in `svelte/server` without its required prop throws the
 * standardized `devPropError` naming the component, prop, and fix.
 */
describe('Chat missing required props', () => {
	it('ChatToolCalls names the prop and the fix', () => {
		expect(() => render(ChatToolCalls, { props: {} as never }).body).toThrow(
			"ChatToolCalls: `calls` must be an array of tool calls, for example calls={[{name: 'search', status: 'complete'}]}."
		);
	});

	it('ChatDictationButton names the prop and the fix', () => {
		expect(() => render(ChatDictationButton, { props: {} as never }).body).toThrow(
			'ChatDictationButton: `dictation` is required: the value of useSpeechRecognition(), for example dictation={dictation}.'
		);
	});
});
