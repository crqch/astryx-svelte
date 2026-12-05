/** PORTS: Chat/ChatComposerDrawer.test.tsx */

import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ChatComposerDrawer from '$lib/components/chat/chat-composer-drawer.svelte';
import SlotProbe from './fixtures/slot-probe.svelte';

/**
 * Ported from Astryx's `Chat/ChatComposerDrawer.test.tsx`, all **3** cases at
 * the 0.5.0 pin. Nothing is dropped and nothing is added.
 *
 * This is `ChatComposerDrawer.test.tsx` and only that. `ChatComposer.test.tsx`
 * is `chat-composer.svelte.test.ts`; `ChatComposerInput.test.tsx` is
 * `chat-composer-input.svelte.test.ts`.
 *
 * ## Project
 *
 * The **client** project (real Chromium). Case 2 renders the drawer collapsed,
 * where the content region is a `0fr` grid row with `opacity: 0` coming out of
 * the compiled StyleX sheet — the point of the case is that a *visually*
 * collapsed region is still in the document and still resolvable from
 * `aria-controls`, which needs the real sheet applied.
 *
 * ## Translations (neither is a dropped case)
 *
 * - `children` is a `Snippet`, so upstream's `<span>Drawer content</span>` is
 *   authored by `slot-probe.svelte` with `slot: 'children'` — the same fixture
 *   every "React passes an element as a prop" case here uses. It renders exactly
 *   upstream's span.
 * - `fireEvent.click(toggle)` becomes a native `element.click()`, as every other
 *   suite in this repo does: it dispatches a bubbling click whose `target` is the
 *   element itself.
 *
 * The toggle's accessible name comes from `@astryx.chatComposerDrawer.expand` /
 * `.collapse` — "Expand Attachments" / "Collapse Attachments" — so upstream's
 * `/Attachments/` matches in both states, as it does upstream.
 */

describe('ChatComposerDrawer', () => {
	it('links the toggle to the drawer content via aria-controls', async () => {
		const screen = await render(SlotProbe, {
			props: {
				component: ChatComposerDrawer,
				slot: 'children',
				text: 'Drawer content',
				rest: { count: 2, label: 'Attachments' }
			}
		});

		const toggle = screen.getByRole('button', { name: /Attachments/ }).element();
		const controlsId = toggle.getAttribute('aria-controls');
		// aria-controls must be present and point at the real content region.
		expect(controlsId).toBeTruthy();
		const region = document.getElementById(controlsId as string);
		expect(region).not.toBeNull();
		expect(region).toContainElement(
			screen.getByText('Drawer content', { exact: true }).element() as HTMLElement
		);
	});

	it('keeps aria-controls resolvable while collapsed (content stays mounted)', async () => {
		const screen = await render(SlotProbe, {
			props: {
				component: ChatComposerDrawer,
				slot: 'children',
				text: 'Drawer content',
				rest: { count: 2, label: 'Attachments', defaultIsCollapsed: true }
			}
		});

		const toggle = screen.getByRole('button', { name: /Attachments/ }).element();
		const controlsId = toggle.getAttribute('aria-controls');
		expect(controlsId).toBeTruthy();
		const region = document.getElementById(controlsId as string);
		expect(region).not.toBeNull();
		expect(region).toContainElement(
			screen.getByText('Drawer content', { exact: true }).element() as HTMLElement
		);
	});

	it('rounds its top corners and its tuck with the composer corner', async () => {
		const screen = await render(SlotProbe, {
			props: {
				component: ChatComposerDrawer,
				slot: 'children',
				text: 'Drawer content',
				rest: { 'data-testid': 'drawer' }
			}
		});

		const drawer = screen.container.querySelector('[data-testid="drawer"]') as HTMLElement;
		const classes = new Set(drawer.className.split(/\s+/).filter(Boolean));
		const decls: string[] = [];
		const walk = (list: CSSRuleList): void => {
			for (const rule of Array.from(list)) {
				const nested = (rule as CSSGroupingRule).cssRules;
				if (nested && !(rule as CSSStyleRule).selectorText) {
					walk(nested);
				} else {
					const text = rule.cssText;
					const brace = text.indexOf('{');
					if (brace === -1) continue;
					const selector = text.slice(0, brace).replaceAll(':not(#\\#)', '').trim();
					const match = /^\.([\w-]+)$/.exec(selector);
					if (match && classes.has(match[1])) {
						decls.push(
							text
								.slice(brace + 1, text.lastIndexOf('}'))
								.trim()
								.replace(/;$/, '')
								.replace(/\s+/g, '')
						);
					}
				}
			}
		};
		for (const sheet of Array.from(document.styleSheets)) {
			try {
				walk(sheet.cssRules);
			} catch {
				// cross-origin
			}
		}

		// The composer sets --_chat-composer-radius, which a theme replaces through
		// `chat-composer` borderRadius; outside a composer it is unset.
		const corner = 'var(--_chat-composer-radius,var(--radius-chat))';
		expect(decls).toContain(`border-start-start-radius:${corner}`);
		expect(decls).toContain(`border-start-end-radius:${corner}`);
		expect(decls).toContain(`margin-bottom:calc(-1*${corner})`);
		expect(decls).toContain(`padding-bottom:calc(var(--spacing-3)+${corner})`);
	});

	it('toggles aria-expanded when the toggle is activated', async () => {
		const screen = await render(SlotProbe, {
			props: {
				component: ChatComposerDrawer,
				slot: 'children',
				text: 'Drawer content',
				rest: { count: 2, label: 'Attachments' }
			}
		});

		const toggle = screen.getByRole('button', { name: /Attachments/ });
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');

		(toggle.element() as HTMLElement).click();
		await expect
			.element(screen.getByRole('button', { name: /Attachments/ }))
			.toHaveAttribute('aria-expanded', 'false');

		(screen.getByRole('button', { name: /Attachments/ }).element() as HTMLElement).click();
		await expect
			.element(screen.getByRole('button', { name: /Attachments/ }))
			.toHaveAttribute('aria-expanded', 'true');
	});
});
