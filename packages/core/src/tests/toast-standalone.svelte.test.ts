/** PORTS: Toast/Toast.standalone.test.tsx */

import { describe, expect, it } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import Toast from '$lib/components/toast/toast.svelte';

const LIVE = '[role="status"], [role="alert"], [aria-live]';

/** Text in the page's shared live regions, which outlive one render. */
const sharedLiveText = () =>
	[...document.querySelectorAll('[data-astryx-live-region]')]
		.map((region) => region.textContent ?? '')
		.join('');

async function nextFrame() {
	await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
}

describe('Toast rendered on its own', () => {
	it.each(['info', 'error'] as const)(
		'holds no live role for a %s card, and keeps its text readable',
		async (type) => {
			const screen = await render(Toast, {
				props: {
					type,
					body: 'Changes saved',
					isAutoHide: false,
					autoHideDuration: 0,
					onDismiss: () => {}
				}
			});
			const text = screen.getByText('Changes saved', { exact: true });
			await expect.element(text).toBeVisible();
			expect(text.element().closest(LIVE)).toBeNull();
		}
	);

	// The caller that renders a Toast on its own owns its announcement, so the
	// card does not speak through the shared channel either.
	it('announces nothing for a custom layout', async () => {
		const before = sharedLiveText();
		const renderContent = createRawSnippet(() => ({
			render: () => '<span>Upload complete</span>'
		}));
		const screen = await render(Toast, {
			props: {
				type: 'info',
				body: 'Upload complete',
				isAutoHide: false,
				autoHideDuration: 0,
				onDismiss: () => {},
				renderContent
			}
		});
		await nextFrame();
		await nextFrame();
		const text = screen.getByText('Upload complete', { exact: true });
		expect(text.element().closest(LIVE)).toBeNull();
		expect(sharedLiveText()).toBe(before);
	});
});
