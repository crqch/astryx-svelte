/** PORTS: Item/Item.test.tsx */
/** PORTS: Item/Item.swipeLayer.test.tsx */

import { flushSync } from 'svelte';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { LinkComponentType } from '$lib/components/link/types.js';
import Item from '$lib/components/item/item.svelte';
import { createSwipe } from '$lib/components/swipe/index.js';
import type { SwipeAction } from '$lib/components/swipe/index.js';
import CustomLink from './fixtures/custom-link.svelte';
import ListFixture from './fixtures/list-fixture.svelte';

/**
 * Astryx's `Item/Item.test.tsx` `swipe` block and its companion
 * `Item/Item.swipeLayer.test.tsx`.
 *
 * The suites are split out of `item.svelte.test.ts` because the gesture needs
 * the browser project's touch+pointer delivery and fake clock. Each entry's
 * `offsetWidth` and row's `clientWidth` are pinned so commit/confirm arithmetic
 * matches upstream deterministically.
 *
 * The link-root cases at the end are counterparts: upstream exercises the
 * `as`-component path through `DropdownMenu`'s link rows, not through `Item`'s
 * own suite.
 */

const xOf = (element: Element | null): number =>
	parseFloat(
		(element as HTMLElement | null)?.style.getPropertyValue('--_item-swipe-travel') || '0'
	);

const confirmOf = (row: HTMLElement): number =>
	parseFloat(row.style.getPropertyValue('--_item-swipe-confirm') || '0');

const panelOf = (row: HTMLElement, side: 'leading' | 'trailing'): HTMLElement | null =>
	row.querySelector<HTMLElement>(`[data-swipe-panel="${side}"]`);

const trackOf = (row: HTMLElement, side: 'leading' | 'trailing'): HTMLElement =>
	panelOf(row, side)?.firstElementChild as HTMLElement;

const entriesOf = (row: HTMLElement, side: 'leading' | 'trailing'): HTMLElement[] =>
	Array.from(trackOf(row, side)?.children ?? []) as HTMLElement[];

/** Pin row and entry widths to match upstream's layout arithmetic (300 px row, 72 px entries). */
function layOut(row: HTMLElement): void {
	Object.defineProperty(row, 'clientWidth', { configurable: true, value: 300 });
	for (const side of ['leading', 'trailing'] as const) {
		if (panelOf(row, side) == null) {
			continue;
		}
		for (const entry of entriesOf(row, side)) {
			Object.defineProperty(entry, 'offsetWidth', {
				configurable: true,
				value: 72
			});
		}
	}
}

interface Contact {
	id: number;
	x: number;
	y: number;
	target: Element;
}

const down = new Map<number, Contact>();

function sendTouch(
	type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
	contact: Contact,
	cancelable = type !== 'touchcancel'
): Event {
	const event = new Event(type, {
		bubbles: true,
		cancelable,
		composed: true
	});
	const toTouch = (c: Contact) => ({
		identifier: c.id,
		clientX: c.x,
		clientY: c.y,
		target: c.target
	});
	Object.defineProperty(event, 'changedTouches', {
		value: [toTouch(contact)]
	});
	Object.defineProperty(event, 'touches', {
		value: [...down.values()].map(toTouch)
	});
	Object.defineProperty(event, 'timeStamp', { value: performance.now() });
	contact.target.dispatchEvent(event);
	return event;
}

function finger(target: Element, id = 1) {
	let contact: Contact = { id, x: 0, y: 10, target };

	const sendPointer = (type: string) => {
		const event = new PointerEvent(type, {
			bubbles: true,
			button: 0,
			buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
			cancelable: true,
			clientX: contact.x,
			clientY: contact.y,
			composed: true,
			isPrimary: down.size === 0 || (down.size === 1 && down.has(id)),
			pointerId: 100 + id,
			pointerType: 'touch'
		});
		Object.defineProperty(event, 'timeStamp', { value: performance.now() });
		contact.target.dispatchEvent(event);
	};

	return {
		down(x: number, y = 10) {
			vi.advanceTimersByTime(16);
			contact = { id, x, y, target };
			sendPointer('pointerdown');
			down.set(id, contact);
			const event = sendTouch('touchstart', contact);
			flushSync();
			return event;
		},
		move(x: number, y = contact.y, { cancelable = true } = {}) {
			vi.advanceTimersByTime(16);
			contact = { ...contact, x, y };
			down.set(id, contact);
			sendPointer('pointermove');
			const event = sendTouch('touchmove', contact, cancelable);
			flushSync();
			return event;
		},
		rest(ms = 320) {
			for (let t = 0; t < ms; t += 16) {
				vi.advanceTimersByTime(16);
				sendPointer('pointermove');
				sendTouch('touchmove', contact);
			}
			flushSync();
		},
		up({ afterMs = 16 } = {}) {
			vi.advanceTimersByTime(afterMs);
			sendPointer('pointerup');
			down.delete(id);
			const event = sendTouch('touchend', contact);
			flushSync();
			return event;
		},
		cancel() {
			sendPointer('pointercancel');
			down.delete(id);
			const event = sendTouch('touchcancel', contact, false);
			flushSync();
			return event;
		}
	};
}

let epoch = 0;

function startSwipeClock(): void {
	vi.useFakeTimers({
		toFake: [
			'setTimeout',
			'clearTimeout',
			'requestAnimationFrame',
			'cancelAnimationFrame',
			'Date',
			'performance'
		]
	});
	epoch += 100_000;
	vi.advanceTimersByTime(epoch);
}

afterEach(() => {
	down.clear();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function settled(): Promise<void> {
	await vi.advanceTimersByTimeAsync(1500);
	flushSync();
}

function caughtUp(): void {
	vi.advanceTimersByTime(1500);
	flushSync();
}

function reduceMotion(): void {
	const matchMedia = window.matchMedia.bind(window);
	vi.stubGlobal('matchMedia', (query: string) => {
		const list = matchMedia(query);
		return query === '(prefers-reduced-motion: reduce)' ? { ...list, matches: true } : list;
	});
}

function dragLeading(row: HTMLElement, travel: number) {
	const f = finger(row);
	f.down(10);
	f.move(20);
	f.move(35);
	f.move(35 + travel / 2);
	f.move(35 + travel);
	f.rest();
	f.up();
	return f;
}

async function renderRow({
	leading = [{ id: 'unread', label: 'Unread', onActivate: vi.fn() }],
	trailing,
	behavior,
	onClick = vi.fn()
}: {
	leading?: SwipeAction[];
	trailing?: SwipeAction[];
	behavior?: 'reveal' | 'commit';
	onClick?: () => void;
} = {}) {
	startSwipeClock();
	const screen = await render(Item, {
		props: {
			label: 'Conversation',
			onclick: onClick,
			'data-testid': 'row',
			swipe: createSwipe({ leading, trailing, swipeBehavior: behavior })
		}
	});
	const row = screen.getByTestId('row').element() as HTMLElement;
	layOut(row);
	return { screen, row, onClick };
}

describe('Item and the swipe layer', () => {
	it('renders a row without swipe actions with no swipe layer at all', async () => {
		const screen = await render(Item, { props: { as: 'li', label: 'Archive' } });
		const row = screen.container.firstElementChild as HTMLElement;
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(row.querySelector('[data-swipe-panel]')).toBeNull();
		expect(row.childElementCount).toBe(1);
	});

	it('renders the layer of a row given swipe at its first render, adding nothing else', async () => {
		const screen = await render(Item, {
			props: {
				label: 'Inbox',
				'data-testid': 'row',
				swipe: createSwipe({
					trailing: [{ id: 'archive', label: 'Archive', onActivate: () => {} }]
				})
			}
		});
		const row = screen.getByTestId('row').element() as HTMLElement;
		const panel = panelOf(row, 'trailing');
		expect(panel).not.toBeNull();
		// The layer adds nothing but the panel: content followed by the panel.
		expect(panel?.parentElement).toBe(row);
		expect(row.childElementCount).toBe(2);
	});
});

describe('swipe', () => {
	beforeEach(() => {
		startSwipeClock();
	});

	it('swipes on the first touch right after mount, with no import to wait for', async () => {
		const screen = await render(Item, {
			props: {
				label: 'Conversation',
				onclick: vi.fn(),
				'data-testid': 'row',
				swipe: createSwipe({
					leading: [{ id: 'unread', label: 'Unread', onActivate: vi.fn() }]
				})
			}
		});
		const row = screen.getByTestId('row').element() as HTMLElement;
		layOut(row);
		dragLeading(row, 45);
		await settled();
		expect(xOf(row)).toBe(72);
	});

	it('is served on a role-less row and a listitem, and not on a row whose role forbids interactive descendants', async () => {
		const swipe = createSwipe({
			leading: [{ id: 'unread', label: 'Unread', onActivate: vi.fn() }]
		});
		const plain = await render(Item, {
			props: { label: 'A', 'data-testid': 'row', swipe }
		});
		expect(panelOf(plain.getByTestId('row').element() as HTMLElement, 'leading')).not.toBeNull();
		await plain.unmount();

		const listItem = await render(Item, {
			props: { as: 'li', label: 'A', 'data-testid': 'row', swipe }
		});
		expect(panelOf(listItem.getByTestId('row').element() as HTMLElement, 'leading')).not.toBeNull();
		await listItem.unmount();

		for (const role of ['option', 'menuitem', 'menuitemcheckbox', 'menuitemradio']) {
			const screen = await render(Item, {
				props: { role, label: 'A', 'data-testid': 'row', swipe }
			});
			expect(panelOf(screen.getByTestId('row').element() as HTMLElement, 'leading')).toBeNull();
			await screen.unmount();
		}
	});

	it('is not served on a row that is the enlarged target of a nested control, nor on a disabled row', async () => {
		const swipe = createSwipe({
			leading: [{ id: 'unread', label: 'Unread', onActivate: vi.fn() }]
		});
		const delegating = await render(Item, {
			props: {
				label: 'A',
				'data-testid': 'row',
				interactiveRef: () => null,
				swipe
			}
		});
		expect(panelOf(delegating.getByTestId('row').element() as HTMLElement, 'leading')).toBeNull();
		await delegating.unmount();

		const disabled = await render(Item, {
			props: { label: 'A', 'data-testid': 'row', isDisabled: true, swipe }
		});
		expect(panelOf(disabled.getByTestId('row').element() as HTMLElement, 'leading')).toBeNull();
		await disabled.unmount();
	});

	it('keeps the panel inert and travel empty at rest', async () => {
		const { row } = await renderRow();
		const panel = panelOf(row, 'leading') as HTMLElement;
		expect(panel).toHaveAttribute('inert');
		expect(row.querySelector('[data-swipe-panel] button')).toBeInTheDocument();
		expect(xOf(row)).toBe(0);
	});

	it('claims a sideways drag, cancels its touchmove, and leaves a vertical drag to the scroller', async () => {
		const { screen, row } = await renderRow();
		const f = finger(row);
		f.down(10);
		expect(f.move(20).defaultPrevented).toBe(true);
		f.move(35);
		f.move(80);
		caughtUp();
		expect(xOf(row)).toBe(70);
		f.rest();
		f.up();
		await settled();
		expect(xOf(row)).toBe(72);
		await screen.unmount();

		// Vertical drag stays unclaimed on a fresh row.
		const vertical = await renderRow();
		const g = finger(vertical.row);
		g.down(10, 10);
		expect(g.move(14, 40).defaultPrevented).toBe(false);
		expect(g.move(18, 90).defaultPrevented).toBe(false);
		g.up();
		await settled();
		expect(xOf(vertical.row)).toBe(0);
	});

	it('never starts a swipe from an uncancelable touchmove', async () => {
		const { row } = await renderRow();
		const f = finger(row);
		f.down(10);
		// When the browser takes a touch before claim, Chromium cancels the pointer
		// and delivers any remaining moves as uncancelable touchmoves.
		const cancel = new PointerEvent('pointercancel', {
			bubbles: true,
			clientX: 10,
			clientY: 10,
			pointerId: 101,
			pointerType: 'touch'
		});
		Object.defineProperty(cancel, 'timeStamp', { value: performance.now() });
		row.dispatchEvent(cancel);
		expect(f.move(30, 10, { cancelable: false }).defaultPrevented).toBe(false);
		expect(f.move(60, 10, { cancelable: false }).defaultPrevented).toBe(false);
		f.up();
		await settled();
		expect(xOf(row)).toBe(0);
	});

	it('keeps a begun swipe when a second finger lands, and cancels back on browser pointercancel', async () => {
		const onActivate = vi.fn();
		const { row } = await renderRow({
			leading: [{ id: 'unread', label: 'Unread', onActivate }]
		});
		const first = finger(row, 1);
		const second = finger(row, 2);
		first.down(10);
		first.move(20);
		first.move(30);
		caughtUp();
		expect(xOf(row)).toBe(20);
		second.down(200);
		expect(first.move(50).defaultPrevented).toBe(true);
		caughtUp();
		expect(xOf(row)).toBe(40);
		second.up();
		first.rest();
		first.up();
		await settled();
		expect(xOf(row)).toBe(72);

		const c = finger(row, 3);
		c.down(150);
		c.move(140);
		c.move(125);
		c.cancel();
		await settled();
		expect(xOf(row)).toBe(0);
		expect(onActivate).not.toHaveBeenCalled();
	});

	it('never swipes under a mouse pointer', async () => {
		const { row } = await renderRow();
		const mouse = (type: string, x: number) => {
			row.dispatchEvent(
				new PointerEvent(type, {
					bubbles: true,
					button: 0,
					buttons: type === 'pointerup' ? 0 : 1,
					clientX: x,
					clientY: 10,
					pointerId: 1,
					pointerType: 'mouse'
				})
			);
			flushSync();
		};
		mouse('pointerdown', 10);
		mouse('pointermove', 60);
		mouse('pointermove', 120);
		mouse('pointerup', 120);
		await settled();
		expect(xOf(row)).toBe(0);
		expect(panelOf(row, 'leading')).toHaveAttribute('inert');
	});

	describe('reveal (the default)', () => {
		it('springs back when released short of half the panel', async () => {
			const { row } = await renderRow();
			dragLeading(row, 5);
			await settled();
			expect(xOf(row)).toBe(0);
			expect(panelOf(row, 'leading')).toHaveAttribute('inert');
		});

		it('rests open past half the panel, with every entry a real button, and fires a tapped entry', async () => {
			const onActivate = vi.fn();
			const onClick = vi.fn();
			const { screen, row } = await renderRow({
				leading: [{ id: 'unread', label: 'Unread', onActivate }],
				onClick
			});
			dragLeading(row, 45);
			await settled();
			expect(xOf(row)).toBe(72);
			const panel = panelOf(row, 'leading') as HTMLElement;
			expect(panel).not.toHaveAttribute('inert');
			const button = screen
				.getByRole('button', { name: 'Unread', exact: true })
				.element() as HTMLButtonElement;
			button.click();
			expect(onActivate).toHaveBeenCalledTimes(1);
			await settled();
			expect(xOf(row)).toBe(0);
			expect(panel).toHaveAttribute('inert');
			expect(onClick).not.toHaveBeenCalled();
		});

		it('keeps a disabled entry focusable but inert on an open row', async () => {
			const onActivate = vi.fn();
			const onClick = vi.fn();
			const { screen, row } = await renderRow({
				leading: [{ id: 'unread', label: 'Unread', onActivate, isDisabled: true }],
				onClick
			});
			dragLeading(row, 45);
			await settled();
			expect(xOf(row)).toBe(72);
			const button = screen
				.getByRole('button', { name: 'Unread', exact: true })
				.element() as HTMLButtonElement;
			expect(button).toHaveAttribute('aria-disabled', 'true');
			expect(button).not.toHaveAttribute('disabled');
			button.focus();
			expect(button).toHaveFocus();
			button.click();
			await settled();
			expect(onActivate).not.toHaveBeenCalled();
			expect(xOf(row)).toBe(72);
			expect(onClick).not.toHaveBeenCalled();
		});

		it('fires a tapped entry while the row is still springing open', async () => {
			const onActivate = vi.fn();
			const onClick = vi.fn();
			const { screen, row } = await renderRow({
				leading: [{ id: 'unread', label: 'Unread', onActivate }],
				onClick
			});
			dragLeading(row, 45);
			const panel = panelOf(row, 'leading') as HTMLElement;
			expect(panel).not.toHaveAttribute('inert');
			(
				screen.getByRole('button', { name: 'Unread', exact: true }).element() as HTMLButtonElement
			).click();
			expect(onActivate).toHaveBeenCalledTimes(1);
			await settled();
			expect(xOf(row)).toBe(0);
			expect(onClick).not.toHaveBeenCalled();
		});

		it('opens on a flick from short of half the panel, and closes on a flick back', async () => {
			const onActivate = vi.fn();
			const { row } = await renderRow({
				leading: [{ id: 'unread', label: 'Unread', onActivate }]
			});
			const f = finger(row);
			f.down(10);
			f.move(25);
			f.move(40);
			f.move(52);
			f.up({ afterMs: 0 });
			await settled();
			expect(xOf(row)).toBe(72);
			expect(onActivate).not.toHaveBeenCalled();

			const g = finger(row);
			g.down(150);
			g.move(140);
			g.move(125);
			g.move(110);
			g.up({ afterMs: 0 });
			await settled();
			expect(xOf(row)).toBe(0);
		});

		it('catches a settling row where it is, without a jump', async () => {
			const { row } = await renderRow();
			const f = finger(row);
			f.down(10);
			f.move(25);
			f.move(40);
			f.move(55);
			f.up({ afterMs: 0 });
			vi.advanceTimersByTime(100);
			const g = finger(row);
			g.down(150);
			g.move(160);
			g.move(175);
			caughtUp();
			const caught = xOf(row);
			expect(caught).toBeGreaterThan(15);
			expect(caught).not.toBeCloseTo(72, 0);
			g.move(185);
			caughtUp();
			expect(xOf(row)).toBeCloseTo(caught + 10, 2);
			g.rest();
			g.up();
			await settled();
			expect(xOf(row)).toBe(72);
		});

		it('holds the row out after a tapped entry with hasRemoval and fires once content leaves box', async () => {
			const onActivate = vi.fn();
			const { screen, row } = await renderRow({
				trailing: [{ id: 'archive', label: 'Archive', onActivate, hasRemoval: true }],
				leading: []
			});
			const f = finger(row);
			f.down(200);
			f.move(185);
			f.move(170);
			f.move(150);
			f.move(130);
			f.rest();
			f.up();
			await settled();
			expect(xOf(row)).toBe(-72);
			(
				screen.getByRole('button', { name: 'Archive', exact: true }).element() as HTMLButtonElement
			).click();
			expect(onActivate).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(300);
			expect(onActivate).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(150);
			expect(onActivate).toHaveBeenCalledTimes(1);
			await settled();
			expect(xOf(row)).toBe(-324);

			const g = finger(row);
			g.down(100);
			g.move(130);
			expect(g.move(160).defaultPrevented).toBe(false);
			g.up();
		});

		it('keeps the other side inert while the row rests open', async () => {
			const { row } = await renderRow({
				leading: [{ id: 'unread', label: 'Unread', onActivate: vi.fn() }],
				trailing: [{ id: 'delete', label: 'Delete', onActivate: vi.fn(), variant: 'destructive' }]
			});
			dragLeading(row, 45);
			await settled();
			expect(xOf(row)).toBe(72);
			expect(panelOf(row, 'leading')).not.toHaveAttribute('inert');
			expect(panelOf(row, 'trailing')).toHaveAttribute('inert');
		});

		it('cross-fades a release under Reduce Motion instead of springing', async () => {
			reduceMotion();
			const { row } = await renderRow();
			dragLeading(row, 20);
			await vi.advanceTimersByTimeAsync(16);
			expect(xOf(row)).toBe(45);
			expect(panelOf(row, 'leading')).not.toHaveAttribute('inert');
			await vi.advanceTimersByTimeAsync(534);
			expect(xOf(row)).toBe(72);
			expect(panelOf(row, 'leading')).not.toHaveAttribute('inert');
		});

		it('closes an open row on content tap, outside pointerdown, Escape, or scroll', async () => {
			const { screen, row, onClick } = await renderRow();
			// Outside pointerdown closes without firing primary.
			dragLeading(row, 45);
			await settled();
			expect(xOf(row)).toBe(72);
			document.body.dispatchEvent(
				new PointerEvent('pointerdown', { bubbles: true, pointerId: 9, pointerType: 'touch' })
			);
			await settled();
			expect(xOf(row)).toBe(0);

			// Escape closes when focus is inside the panel.
			dragLeading(row, 45);
			await settled();
			const button = screen
				.getByRole('button', { name: 'Unread', exact: true })
				.element() as HTMLButtonElement;
			button.focus();
			button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await settled();
			expect(xOf(row)).toBe(0);

			// Scroll closes.
			dragLeading(row, 45);
			await settled();
			document.dispatchEvent(new Event('scroll'));
			await settled();
			expect(xOf(row)).toBe(0);

			// Tap on primary content closes without firing row onClick.
			dragLeading(row, 45);
			await settled();
			const f = finger(row);
			f.down(200);
			f.up();
			// Browser touch compatibility click carries detail: 1 (keyboard/AT detail: 0 always passes).
			(row.querySelector(':scope > button') as HTMLButtonElement).dispatchEvent(
				new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
			);
			await settled();
			expect(xOf(row)).toBe(0);
			expect(onClick).not.toHaveBeenCalled();
		});

		it('lays the entries outermost last with row-reverse on leading and outermost variant on panel', async () => {
			const { row } = await renderRow({
				leading: [
					{ id: 'unread', label: 'Unread', onActivate: vi.fn() },
					{ id: 'pin', label: 'Pin', onActivate: vi.fn() }
				],
				trailing: [
					{ id: 'archive', label: 'Archive', onActivate: vi.fn() },
					{ id: 'delete', label: 'Delete', onActivate: vi.fn(), variant: 'destructive' }
				]
			});
			const leadingTrack = trackOf(row, 'leading');
			const trailingTrack = trackOf(row, 'trailing');
			expect(getComputedStyle(leadingTrack).flexDirection).toBe('row-reverse');
			expect(getComputedStyle(trailingTrack).flexDirection).toBe('row');
			const trackCoverColor = getComputedStyle(trailingTrack, '::before').backgroundColor;
			const deleteColor = getComputedStyle(
				trailingTrack.lastElementChild as HTMLElement
			).backgroundColor;
			expect(trackCoverColor).toBe(deleteColor);
		});

		describe('the full swipe', () => {
			it('confirms past the threshold, slides out and fires, or cancels when backed out', async () => {
				const onActivate = vi.fn();
				const { row } = await renderRow({
					leading: [{ id: 'unread', label: 'Unread', onActivate }]
				});
				const backedOut = finger(row);
				backedOut.down(10);
				backedOut.move(20);
				backedOut.move(35);
				backedOut.move(35 + 230);
				backedOut.move(35 + 150);
				backedOut.rest();
				backedOut.up();
				await settled();
				expect(xOf(row)).toBe(0);
				expect(onActivate).not.toHaveBeenCalled();

				const confirmed = finger(row);
				confirmed.down(10);
				confirmed.move(20);
				confirmed.move(35);
				confirmed.move(35 + 150);
				confirmed.move(35 + 260);
				caughtUp();
				expect(confirmOf(row)).toBeGreaterThan(0);
				confirmed.up({ afterMs: 0 });
				await settled();
				expect(onActivate).toHaveBeenCalledTimes(1);
				await settled();
				expect(xOf(row)).toBe(0);
			});

			it('never confirms toward a disabled outermost entry', async () => {
				const onActivate = vi.fn();
				const { row } = await renderRow({
					leading: [{ id: 'unread', label: 'Unread', onActivate, isDisabled: true }]
				});
				const f = finger(row);
				f.down(10);
				f.move(20);
				f.move(35);
				f.move(35 + 260);
				caughtUp();
				expect(xOf(row)).toBe(285);
				expect(confirmOf(row)).toBe(0);
				f.rest();
				f.up();
				await settled();
				expect(onActivate).not.toHaveBeenCalled();
				expect(xOf(row)).toBe(72);
			});
		});
	});

	describe('commit', () => {
		it('slides out and fires on a confirmed full swipe; nothing rests', async () => {
			const onActivate = vi.fn();
			const { row } = await renderRow({
				behavior: 'commit',
				leading: [{ id: 'unread', label: 'Unread', onActivate }]
			});
			const panel = panelOf(row, 'leading') as HTMLElement;
			expect(panel).toHaveAttribute('aria-hidden', 'true');
			expect(panel.querySelector('button')).toBeNull();
			dragLeading(row, 220);
			await vi.advanceTimersByTimeAsync(100);
			expect(xOf(row)).toBeGreaterThan(220);
			await settled();
			expect(onActivate).toHaveBeenCalledTimes(1);
			await settled();
			expect(xOf(row)).toBe(0);
			expect(panel).toHaveAttribute('aria-hidden', 'true');
		});

		it('springs back from any release short of the commit point, even past the panel', async () => {
			const onActivate = vi.fn();
			const { row } = await renderRow({
				behavior: 'commit',
				leading: [{ id: 'unread', label: 'Unread', onActivate }]
			});
			dragLeading(row, 100);
			await settled();
			expect(onActivate).not.toHaveBeenCalled();
			expect(xOf(row)).toBe(0);
		});

		it('holds out after a committed entry with hasRemoval', async () => {
			const onActivate = vi.fn();
			const { row } = await renderRow({
				behavior: 'commit',
				leading: [{ id: 'archive', label: 'Archive', onActivate, hasRemoval: true }]
			});
			dragLeading(row, 220);
			await settled();
			expect(onActivate).toHaveBeenCalledTimes(1);
			await settled();
			expect(xOf(row)).toBe(324);
		});

		it('warns in development when a committing side has more than one entry', async () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			try {
				await renderRow({
					behavior: 'commit',
					leading: [
						{ id: 'unread', label: 'Unread', onActivate: vi.fn() },
						{ id: 'pin', label: 'Pin', onActivate: vi.fn() }
					]
				});
				expect(warn).toHaveBeenCalledWith(expect.stringContaining("swipeBehavior: 'commit'"));
			} finally {
				warn.mockRestore();
			}
		});
	});

	it('gives the root back its own styles when swipe goes away', async () => {
		const swipe = createSwipe({
			leading: [{ id: 'unread', label: 'Unread', onActivate: vi.fn() }]
		});
		const screen = await render(Item, {
			props: { label: 'Conversation', onclick: vi.fn(), 'data-testid': 'row', swipe }
		});
		const row = screen.getByTestId('row').element() as HTMLElement;
		const withSwipeClass = row.className;
		expect(panelOf(row, 'leading')).not.toBeNull();

		await screen.rerender({
			label: 'Conversation',
			onclick: vi.fn(),
			'data-testid': 'row',
			swipe: undefined
		});
		expect(panelOf(row, 'leading')).toBeNull();
		expect(row.className).not.toBe(withSwipeClass);
	});

	describe('module-scope swipe with ListItem itemKey', () => {
		it('hands each row onActivate the action id and that row itemKey', async () => {
			const onArchive = vi.fn();
			const mailSwipe = createSwipe({
				leading: [{ id: 'archive', label: 'Archive', onActivate: onArchive }]
			});
			const screen = await render(ListFixture, {
				props: {
					items: [
						{ props: { label: 'First', 'data-testid': 'first', itemKey: 7, swipe: mailSwipe } },
						{ props: { label: 'Second', 'data-testid': 'second', itemKey: 'b', swipe: mailSwipe } }
					]
				}
			});

			for (const [testId, itemKey] of [
				['first', 7],
				['second', 'b']
			] as const) {
				const row = screen.getByTestId(testId).element() as HTMLElement;
				layOut(row);
				dragLeading(row, 45);
				await settled();
				expect(xOf(row)).toBe(72);
				const archive = row.querySelector<HTMLButtonElement>('[data-swipe-panel="leading"] button');
				expect(archive?.textContent).toBe('Archive');
				archive?.click();
				expect(onArchive).toHaveBeenLastCalledWith({ id: 'archive', itemKey });
			}
			expect(onArchive).toHaveBeenCalledTimes(2);
		});
	});

	describe('inline createSwipe updates', () => {
		it('reads the newest behavior and handler across rerenders', async () => {
			const first = vi.fn();
			const second = vi.fn();
			const screen = await render(Item, {
				props: {
					label: 'Conversation',
					onclick: vi.fn(),
					'data-testid': 'row',
					swipe: createSwipe({
						leading: [{ id: 'unread', label: 'Unread', onActivate: first }]
					})
				}
			});
			const row = screen.getByTestId('row').element() as HTMLElement;
			layOut(row);
			await screen.rerender({
				label: 'Conversation',
				onclick: vi.fn(),
				'data-testid': 'row',
				swipe: createSwipe({
					swipeBehavior: 'commit',
					leading: [{ id: 'unread', label: 'Unread', onActivate: second }]
				})
			});
			dragLeading(row, 45);
			await settled();
			expect(xOf(row)).toBe(0);
			dragLeading(row, 220);
			await settled();
			expect(second).toHaveBeenCalledTimes(1);
			expect(first).not.toHaveBeenCalled();
		});
	});

	it('reads direction logically under RTL with negative sign and travel', async () => {
		const screen = await render(Item, {
			props: {
				label: 'Conversation',
				onclick: vi.fn(),
				'data-testid': 'row',
				swipe: createSwipe({
					leading: [{ id: 'unread', label: 'Unread', onActivate: vi.fn() }]
				})
			}
		});
		const row = screen.getByTestId('row').element() as HTMLElement;
		row.setAttribute('dir', 'rtl');
		layOut(row);
		const f = finger(row);
		f.down(200);
		f.move(190);
		f.move(175);
		f.move(140);
		caughtUp();
		expect(panelOf(row, 'leading')?.style.getPropertyValue('--_item-swipe-sign')).toBe('-1');
		expect(xOf(row)).toBe(-60);
		f.rest();
		f.up();
		await settled();
		expect(xOf(row)).toBe(-72);
	});

	describe('deprecated swipeActions and swipeBehavior', () => {
		beforeAll(async () => {
			await import('$lib/components/swipe/swipe-actions-layer.svelte');
		});

		it('keeps an open row open when relabelling a matching action, and warns on coexistence', async () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			try {
				const screen = await render(Item, {
					props: {
						label: 'Conversation',
						onclick: vi.fn(),
						'data-testid': 'row',
						swipeActions: {
							leading: [{ label: 'Read', onActivate: vi.fn() }]
						}
					}
				});
				const row = screen.getByTestId('row').element() as HTMLElement;
				await vi.waitFor(() => expect(panelOf(row, 'leading')).not.toBeNull());
				layOut(row);
				dragLeading(row, 45);
				await settled();
				expect(xOf(row)).toBe(72);

				await screen.rerender({
					label: 'Conversation',
					onclick: vi.fn(),
					'data-testid': 'row',
					swipeActions: {
						leading: [{ label: 'Unread', onActivate: vi.fn() }]
					}
				});
				await settled();
				expect(xOf(row)).toBe(72);
				await expect
					.element(screen.getByRole('button', { name: 'Unread', exact: true }))
					.toBeInTheDocument();

				const preferred = vi.fn();
				await render(Item, {
					props: {
						label: 'Coexist',
						'data-testid': 'coexist',
						swipe: createSwipe({
							leading: [{ id: 'pin', label: 'Pin', onActivate: preferred }]
						}),
						swipeActions: {
							leading: [{ label: 'Old', onActivate: vi.fn() }]
						}
					}
				});
				expect(warn).toHaveBeenCalledWith(expect.stringContaining('swipeActions'));
			} finally {
				warn.mockRestore();
			}
		});
	});
});

describe('Item link root', () => {
	it('renders the caller component as the row root and carries href, target and rel on it', async () => {
		const screen = await render(Item, {
			props: {
				as: CustomLink as LinkComponentType,
				label: 'Link row',
				href: '/inbox',
				target: '_blank',
				rel: 'sponsored',
				role: 'menuitem',
				'data-testid': 'row'
			}
		});
		const row = screen.getByTestId('row').element() as HTMLElement;
		expect(row.tagName).toBe('A');
		expect(row).toHaveAttribute('data-custom-link');
		expect(row).toHaveAttribute('href', '/inbox');
		expect(row).toHaveAttribute('target', '_blank');
		expect(row).toHaveAttribute('rel', 'sponsored noopener noreferrer');
		expect(row).toHaveAttribute('role', 'menuitem');
		// The root is the link, so no invisible anchor and no tab-stop-adding
		// button is rendered inside it.
		expect(row.querySelector('a')).toBeNull();
		expect(row.querySelector('button')).toBeNull();
	});

	it('keeps a disabled link root in the tree but gives it no destination', async () => {
		const screen = await render(Item, {
			props: {
				as: CustomLink as LinkComponentType,
				label: 'Link row',
				href: '/inbox',
				target: '_blank',
				rel: 'sponsored',
				role: 'menuitem',
				isDisabled: true,
				'data-testid': 'row'
			}
		});
		const row = screen.getByTestId('row').element() as HTMLElement;
		expect(row.tagName).toBe('A');
		expect(row).not.toHaveAttribute('href');
		expect(row).not.toHaveAttribute('target');
		expect(row).not.toHaveAttribute('rel');
		expect(row).toHaveAttribute('aria-disabled', 'true');
	});

	it('renders a component root without href through the same seam', async () => {
		const screen = await render(Item, {
			props: {
				as: CustomLink as LinkComponentType,
				label: 'Component row',
				role: 'listitem',
				'data-testid': 'row'
			}
		});
		const row = screen.getByTestId('row').element() as HTMLElement;
		expect(row.tagName).toBe('A');
		expect(row).not.toHaveAttribute('href');
		expect(row).toHaveAttribute('role', 'listitem');
	});
});
