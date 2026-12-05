/** PORTS: Table/TableHeaderCell.truncationTooltip.test.tsx */

// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file table-header-cell-truncation-tooltip.svelte.test.ts
 * @input Uses vitest, vitest-browser-svelte, Table, useTableSortable
 * @output Unit tests for the tooltip that shows a header cell's heading when
 *   its column cuts it short
 * @position Testing; validates that a cut heading shows in full on hover and,
 *   where the header is interactive, on keyboard focus, that it adds no
 *   description, and that a heading that fits shows no tooltip
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import TableHeaderTruncationFixture, {
	DEPARTMENT,
	HEADING
} from './fixtures/table-header-truncation-fixture.svelte';
// Loaded up front, so the tooltip renders at once.
import '$lib/components/tooltip/undescribed-tooltip.svelte';

/** Makes every element report content wider than its box, as a cut heading is. */
function withOverflow(isOverflowing: boolean | ((element: HTMLElement) => boolean)): () => void {
	const elementProto = window.Element.prototype;
	const htmlProto = window.HTMLElement.prototype;
	const original = {
		scrollWidth: Object.getOwnPropertyDescriptor(elementProto, 'scrollWidth'),
		clientWidth: Object.getOwnPropertyDescriptor(elementProto, 'clientWidth'),
		offsetWidth: Object.getOwnPropertyDescriptor(htmlProto, 'offsetWidth')
	};
	Object.defineProperty(elementProto, 'scrollWidth', {
		configurable: true,
		get(this: Element) {
			const isCut =
				typeof isOverflowing === 'function' ? isOverflowing(this as HTMLElement) : isOverflowing;
			return isCut ? 400 : 100;
		}
	});
	Object.defineProperty(elementProto, 'clientWidth', {
		configurable: true,
		get: () => 100
	});
	Object.defineProperty(htmlProto, 'offsetWidth', {
		configurable: true,
		get: () => 100
	});
	return () => {
		if (original.scrollWidth) {
			Object.defineProperty(elementProto, 'scrollWidth', original.scrollWidth);
		} else {
			delete (elementProto as unknown as Record<string, unknown>).scrollWidth;
		}
		if (original.clientWidth) {
			Object.defineProperty(elementProto, 'clientWidth', original.clientWidth);
		} else {
			delete (elementProto as unknown as Record<string, unknown>).clientWidth;
		}
		if (original.offsetWidth) {
			Object.defineProperty(htmlProto, 'offsetWidth', original.offsetWidth);
		} else {
			delete (htmlProto as unknown as Record<string, unknown>).offsetWidth;
		}
	};
}

function withFocusVisible(): void {
	const realMatches = Element.prototype.matches;
	vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
		this: Element,
		selector: string
	) {
		return selector === ':focus-visible' ? true : realMatches.call(this, selector);
	});
}

function tooltip(): HTMLElement | null {
	return (document.querySelector('[role="tooltip"]:popover-open') as HTMLElement | null) ?? null;
}

const SORT_BUTTON_NAME = `Sort by ${HEADING}`;

let restore: (() => void) | null = null;

// Focus counts as keyboard focus only after a key press: the modality reader
// is shared across the document, so each test starts from a keyboard press.
beforeEach(() => {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
});

afterEach(() => {
	restore?.();
	restore = null;
	vi.restoreAllMocks();
});

describe('TableHeaderCell truncation tooltip', () => {
	it('closes when focus leaves the header', async () => {
		restore = withOverflow(true);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'sortable' }
		});
		const sortButton = screen
			.getByRole('button', { name: SORT_BUTTON_NAME, exact: true })
			.element() as HTMLElement;
		sortButton.focus();
		await vi.waitFor(() => {
			expect(tooltip()).toHaveTextContent(HEADING);
		});
		sortButton.blur();
		await vi.waitFor(() => {
			expect(tooltip()).toBeNull();
		});
	});

	it('shows nothing on keyboard focus when the header wraps', async () => {
		restore = withOverflow(true);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'sortable', textOverflow: 'wrap' }
		});
		const sortButton = screen
			.getByRole('button', { name: SORT_BUTTON_NAME, exact: true })
			.element() as HTMLElement;
		sortButton.focus();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(tooltip()).toBeNull();
	});

	it('shows nothing on a mouse hover, as before', async () => {
		restore = withOverflow(true);
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'plain' }
		});
		const header = screen.getByRole('columnheader').element();
		header.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
		header.dispatchEvent(
			new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' })
		);
		header.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
		header.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
		await new Promise((resolve) => setTimeout(resolve, 600));
		expect(tooltip()).toBeNull();
	});

	it('shows the full heading on keyboard focus of a sortable header', async () => {
		restore = withOverflow(true);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'sortable' }
		});
		const sortButton = screen
			.getByRole('button', { name: SORT_BUTTON_NAME, exact: true })
			.element() as HTMLElement;
		sortButton.focus();
		await vi.waitFor(() => {
			expect(tooltip()).toHaveTextContent(HEADING);
		});
		expect(sortButton).not.toHaveAttribute('aria-describedby');
		// In this port the sort button still carries `Sort by <heading>` per
		// `table-sortable.svelte.test.ts`; nothing in the header adds an
		// extra `aria-describedby` from the truncation tooltip.
		const header = screen.getByRole('columnheader').element();
		await expect
			.element(screen.getByRole('button', { name: SORT_BUTTON_NAME, exact: true }))
			.toHaveAccessibleName(SORT_BUTTON_NAME);
		await expect
			.element(screen.getByRole('button', { name: SORT_BUTTON_NAME, exact: true }))
			.toHaveAccessibleDescription('');
		expect(header).not.toHaveAttribute('aria-describedby');
	});

	it('shows no tooltip when the heading fits', async () => {
		restore = withOverflow(false);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'sortable' }
		});
		(
			screen.getByRole('button', { name: SORT_BUTTON_NAME, exact: true }).element() as HTMLElement
		).focus();
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(tooltip()).toBeNull();
	});

	it('measures nothing at rest', async () => {
		const elementProto = window.Element.prototype;
		const original = Object.getOwnPropertyDescriptor(elementProto, 'scrollWidth');
		let reads = 0;
		Object.defineProperty(elementProto, 'scrollWidth', {
			configurable: true,
			get(this: Element) {
				// TableScrollWrapper's useScrollableArea measures the outer viewport
				// box at mount; check that nothing inside the table reads scrollWidth.
				if (this.closest?.('table') != null) {
					reads += 1;
				}
				return 400;
			}
		});
		try {
			// A plain renderer keeps the body cell's own truncation tooltip out of
			// the count, so only the header cell could read a layout.
			await render(TableHeaderTruncationFixture, {
				props: { mode: 'plain-cell' }
			});
			expect(reads).toBe(0);
		} finally {
			if (original) {
				Object.defineProperty(elementProto, 'scrollWidth', original);
			}
		}
	});
});

describe('TableHeaderCell truncation tooltip with row selection', () => {
	it("shows no tooltip for the select-all cell's screen-reader label", async () => {
		// The visually hidden label clips by design; it is not a cut heading.
		restore = withOverflow(true);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'selectable' }
		});
		(screen.getByLabelText('Select all rows', { exact: true }).element() as HTMLElement).focus();
		await new Promise((resolve) => setTimeout(resolve, 400));
		const matching = Array.from(document.querySelectorAll('[role="tooltip"]')).filter((el) =>
			/select all/i.test(el.textContent ?? '')
		);
		expect(matching).toHaveLength(0);
	});
});

describe('TableHeaderCell truncation tooltip with a field in the header', () => {
	it('shows nothing when a pointer focuses a field in a cut header', async () => {
		restore = withOverflow(true);
		// A text field a pointer focused still matches :focus-visible.
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'field' }
		});
		const field = screen.getByLabelText('Filter payouts', { exact: true }).element() as HTMLElement;
		document.dispatchEvent(
			new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' })
		);
		field.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
		field.focus();
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(tooltip()).toBeNull();
	});
});

describe('TableHeaderCell truncation tooltip with header controls', () => {
	it('ignores focus that a portal inside the header delivers', async () => {
		restore = withOverflow(true);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'portal' }
		});
		(
			screen.getByRole('button', { name: 'Apply filter', exact: true }).element() as HTMLElement
		).focus();
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(tooltip()).toBeNull();
	});

	it("does not take a field's own overflow for a cut heading", async () => {
		// Only the field's value is wider than its box; the heading fits.
		restore = withOverflow((element) => element.tagName === 'INPUT');
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'field-short' }
		});
		(screen.getByLabelText('Filter payouts', { exact: true }).element() as HTMLElement).focus();
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(tooltip()).toBeNull();
	});
});

describe('TableHeaderCell truncation tooltip with an inline enum filter', () => {
	function headingTooltips(): Element[] {
		return Array.from(document.querySelectorAll('[role="tooltip"]')).filter((el) =>
			(el.textContent ?? '').includes(DEPARTMENT)
		);
	}

	function focusFilter(container: HTMLElement): void {
		const header = container.querySelector('th');
		expect(header).not.toBeNull();
		const control = header!.querySelector<HTMLElement>(
			'button, input, [tabindex]:not([tabindex="-1"])'
		);
		expect(control).not.toBeNull();
		control?.focus();
	}

	it("shows nothing under a fitting heading when the filter's value is cut", async () => {
		// Only the filter's own value clips; the heading fits.
		restore = withOverflow(
			(element) =>
				element.closest('input, [role="combobox"], [role="listbox"], [role="textbox"]') != null
		);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'inline-filter' }
		});
		focusFilter(screen.container);
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(headingTooltips()).toHaveLength(0);
	});

	it('shows only the heading, not the filter value, when the heading is cut', async () => {
		restore = withOverflow(true);
		withFocusVisible();
		const screen = await render(TableHeaderTruncationFixture, {
			props: { mode: 'inline-filter' }
		});
		focusFilter(screen.container);
		await vi.waitFor(() => {
			expect(headingTooltips()).toHaveLength(1);
		});
		expect(headingTooltips()[0].textContent?.trim()).toBe(DEPARTMENT);
	});
});
