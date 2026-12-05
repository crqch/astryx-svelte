/** PORTS: Chat/useSpeechRecognition.ssr.test.tsx */

import { afterEach, describe, expect, it } from 'vitest';
import { hydrate, unmount } from 'svelte';
import Fixture from './fixtures/use-speech-recognition-ssr-fixture.svelte';

/**
 * SSR acceptance test for `useSpeechRecognition` and `ChatDictationButton`,
 * ported from Astryx's `Chat/useSpeechRecognition.ssr.test.tsx`.
 *
 * Server markup comes from `/__ssr-fixture` (`svelte/server` render), then
 * `hydrate()` adopts it in real Chromium where `window.SpeechRecognition` is
 * present.
 */

async function serverRender(): Promise<string> {
	const query = new URLSearchParams({
		module: '/src/tests/fixtures/use-speech-recognition-ssr-fixture.svelte',
		props: JSON.stringify({})
	});
	const response = await fetch(`/__ssr-fixture?${query}`);
	const payload = await response.json();
	if (!response.ok) throw new Error(`SSR render failed: ${payload.error}`);
	return payload.body as string;
}

type SpeechWindow = { SpeechRecognition?: unknown };

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
	delete (window as unknown as SpeechWindow).SpeechRecognition;
});

describe('useSpeechRecognition: server render and hydration', () => {
	it('hydrates without a mismatch and shows the dictation button after hydration', async () => {
		const serverHtml = await serverRender();
		const target = document.createElement('div');
		target.innerHTML = serverHtml;
		expect(target.querySelector('button')).toBeNull();
		document.body.appendChild(target);

		(window as unknown as SpeechWindow).SpeechRecognition = class {};
		const errors: unknown[] = [];
		const consoleError = console.error;
		console.error = (...args: unknown[]) => {
			errors.push(args[0]);
		};
		let component: Record<string, unknown> | null = null;
		try {
			component = hydrate(Fixture, { target }) as Record<string, unknown>;
		} finally {
			console.error = consoleError;
		}
		cleanup = () => {
			if (component) unmount(component);
			target.remove();
		};

		const messages = errors.map((error) => String(error)).join('\n');
		expect(messages).not.toContain('Failed to hydrate');
		expect(messages).not.toMatch(/hydrat/i);
		await expect.poll(() => target.querySelector('button')).not.toBeNull();
	});
});
