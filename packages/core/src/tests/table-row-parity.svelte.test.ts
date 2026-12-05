/** PORTS: Table/TableRowParity.test.tsx */

// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * A body row carries the `table-row` target's `parity` visual prop
 * (`data-parity`) and, in a striped table, its `striped` state
 * (`data-striped`), so a theme can style either stripe.
 *
 * 11 of 12 cases from upstream `Table/TableRowParity.test.tsx` are ported; the
 * windowed-table parity case (`useTableRowsVirtualization`) is deferred until
 * row virtualization is ported to Svelte.
 */
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { defineTheme } from '$lib/theme/define-theme.js';
import { generateThemeCSS } from '$lib/theme/generate-theme-rules.js';
import TableRowParityFixture, { people } from './fixtures/table-row-parity-fixture.svelte';

function bodyRows(container: ParentNode): HTMLElement[] {
	return [
		...container.querySelectorAll<HTMLElement>(
			'tbody tr:not([aria-hidden]):not([data-expansion-panel])'
		)
	];
}

function parities(rows: HTMLElement[]): (string | null)[] {
	return rows.map((row) => row.getAttribute('data-parity'));
}

describe('table-row parity in a data-driven table', () => {
	it('marks body rows odd, even, odd… from the first body row', async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'data' }
		});
		expect(parities(bodyRows(screen.container))).toEqual(['odd', 'even', 'odd', 'even', 'odd']);
	});

	it('gives the header row no parity and no striped state', async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'data', isStriped: true }
		});
		const header = screen.container.querySelector('thead tr')!;
		expect(header).not.toHaveAttribute('data-parity');
		expect(header).not.toHaveAttribute('data-striped');
	});

	it('marks body rows striped only when the table is striped', async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'data', isStriped: false }
		});
		for (const row of bodyRows(screen.container)) {
			expect(row).not.toHaveAttribute('data-striped');
		}
		await screen.rerender({ mode: 'data', isStriped: true });
		for (const row of bodyRows(screen.container)) {
			expect(row).toHaveAttribute('data-striped', 'striped');
		}
	});

	it('keeps each row on its display stripe after the data is reordered', async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'data', data: people }
		});
		const reversed = [...people].reverse();
		await screen.rerender({ mode: 'data', data: reversed });
		const rows = bodyRows(screen.container);
		expect(rows.map((row) => row.textContent?.trim())).toEqual(
			reversed.map((person) => person.name)
		);
		expect(parities(rows)).toEqual(['odd', 'even', 'odd', 'even', 'odd']);
	});

	it('does not count an open expansion panel as a row', async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'expansion' }
		});
		const panel = screen.container.querySelector('tr[data-expansion-panel]')!;
		expect(panel).not.toHaveAttribute('data-parity');
		expect(parities(bodyRows(screen.container))).toEqual(['odd', 'even', 'odd', 'even', 'odd']);
	});

	it("reaches a pinned column: a theme's row fill also writes the --table-row-overlay a pinned cell replays", async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'pinned' }
		});
		const rows = bodyRows(screen.container);
		// Every row says its stripe, the pinned cell in it included.
		expect(parities(rows)).toEqual(['odd', 'even', 'odd', 'even', 'odd']);
		for (const tr of rows) {
			expect(tr.querySelector<HTMLElement>('td')?.style.insetInlineStart).toBe('0px');
		}
		// A pinned cell paints an opaque base plus the row's
		// --table-row-overlay: a theme's row fill, at rest and in :hover, writes
		// that variable too.
		const css = generateThemeCSS(
			defineTheme({
				name: 'zebra',
				components: {
					'table-row': {
						base: { ':hover': { backgroundColor: '#f5f5f5' } },
						'parity:odd+striped': { backgroundColor: '#f9f9f9' }
					}
				}
			})
		).component;
		const stripe =
			/\.astryx-table-row\[data-parity="odd"\]\[data-striped="striped"\] \{([^}]*)\}/.exec(
				css
			)?.[1];
		expect(stripe).toMatch(/background-color:\s*#f9f9f9/);
		expect(stripe).toMatch(/--table-row-overlay:\s*#f9f9f9/);
		const hover = /\.astryx-table-row:hover[^{]*\{([^}]*)\}/.exec(css)?.[1];
		expect(hover).toMatch(/--table-row-overlay:\s*#f5f5f5/);
	});
});

describe('table-row parity in a children-mode table', () => {
	it("gives body rows the striped state but no parity: their position is the caller's", async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'children-list', showBo: false }
		});
		const rows = bodyRows(screen.container);
		expect(rows.map((tr) => tr.textContent?.trim())).toEqual(['Ada', 'Cy']);
		expect(parities(rows)).toEqual([null, null]);
		for (const tr of rows) {
			expect(tr).toHaveAttribute('data-striped', 'striped');
		}
	});

	it('marks every footer row of a striped table striped, the rows Core may stripe, and gives none parity', async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'children-footer' }
		});
		const header = screen.container.querySelector('thead tr')!;
		expect(header).not.toHaveAttribute('data-parity');
		expect(header).not.toHaveAttribute('data-striped');
		const footer = [...screen.container.querySelectorAll('tfoot tr')];
		expect(footer).toHaveLength(2);
		for (const tr of footer) {
			expect(tr).toHaveAttribute('data-striped', 'striped');
			expect(tr).not.toHaveAttribute('data-parity');
		}
		// The footer row Core paints with its stripe is one a theme's striped
		// rule reaches.
		expect(
			footer.map((tr) =>
				tr.matches('[data-striped="striped"]:nth-child(even of :not([data-expansion-panel]))')
			)
		).toEqual([false, true]);
	});

	it('starts a table nested in a body cell outside any body', async () => {
		// The outer table is data-driven, so its rows hand down a stripe; the
		// inner table's header and footer rows must not take it.
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'nested' }
		});
		const outer = screen.container.querySelector('table tbody tr')!;
		expect(outer).toHaveAttribute('data-parity', 'odd');
		for (const tr of screen.container.querySelectorAll('table table tr')) {
			expect(tr).not.toHaveAttribute('data-parity');
			// The inner table is not striped.
			expect(tr).not.toHaveAttribute('data-striped');
		}
	});

	it('adds nothing to a row outside a Table', async () => {
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'standalone' }
		});
		const tr = screen.container.querySelector('tr')!;
		expect(tr).not.toHaveAttribute('data-parity');
		expect(tr).not.toHaveAttribute('data-striped');
	});
});

describe('a theme styles a stripe', () => {
	it("matches a theme's parity:odd+striped rule on odd rows of a striped table only", async () => {
		const css = generateThemeCSS(
			defineTheme({
				name: 'zebra',
				components: {
					'table-row': { 'parity:odd+striped': { backgroundColor: '#f9f9f9' } }
				}
			})
		).component;
		const selector = /(\.astryx-table-row\[[^{]+\]) \{/.exec(css)?.[1];
		expect(selector).toBe('.astryx-table-row[data-parity="odd"][data-striped="striped"]');
		const screen = await render(TableRowParityFixture, {
			props: { mode: 'theme-pair' }
		});
		const [striped, plain] = screen.container.querySelectorAll<HTMLElement>('table');
		expect(bodyRows(striped).map((tr) => tr.matches(selector as string))).toEqual([
			true,
			false,
			true,
			false,
			true
		]);
		for (const tr of bodyRows(plain)) {
			expect(tr.matches(selector as string)).toBe(false);
		}
	});
});
