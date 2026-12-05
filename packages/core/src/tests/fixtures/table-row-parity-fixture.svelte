<script lang="ts" module>
	import type { TableColumn } from '$lib/components/table/table-types.js';

	export interface Person extends Record<string, unknown> {
		id: string;
		name: string;
	}

	export const people: Person[] = ['Ada', 'Bo', 'Cy', 'Di', 'Ed'].map((name) => ({
		id: name.toLowerCase(),
		name
	}));

	export const baseColumns: TableColumn<Person>[] = [{ key: 'name', header: 'Name' }];

	export type ParityFixtureMode =
		| 'data'
		| 'expansion'
		| 'pinned'
		| 'children-list'
		| 'children-footer'
		| 'nested'
		| 'standalone'
		| 'theme-pair';
</script>

<script lang="ts">
	import Table from '$lib/components/table/table.svelte';
	import TableBody from '$lib/components/table/table-body.svelte';
	import TableCell from '$lib/components/table/table-cell.svelte';
	import TableHeader from '$lib/components/table/table-header.svelte';
	import TableHeaderCell from '$lib/components/table/table-header-cell.svelte';
	import TableFooter from '$lib/components/table/table-footer.svelte';
	import TableRow from '$lib/components/table/table-row.svelte';
	import { useTableRowExpansion } from '$lib/components/table/plugins/row-expansion/use-table-row-expansion.js';
	import { useTableStickyColumns } from '$lib/components/table/plugins/sticky-columns/use-table-sticky-columns.js';
	import { pixel } from '$lib/components/table/column-utils.js';

	interface Props {
		mode: ParityFixtureMode;
		data?: Person[];
		isStriped?: boolean;
		showBo?: boolean;
	}

	const { mode, data = people, isStriped = false, showBo = false }: Props = $props();

	let open = $state(new Set<string>(['ada']));
	const expansion = useTableRowExpansion<Person>(() => ({
		expandedKeys: open,
		onToggle: (key) => {
			const next = new Set(open);
			if (next.has(key)) {
				next.delete(key);
			} else {
				next.add(key);
			}
			open = next;
		},
		getRowKey: (person) => person.id,
		renderExpanded: expandedRow
	}));

	const sticky = useTableStickyColumns<Person>(() => ({ startKeys: ['name'] }));

	const pinnedColumns: TableColumn<Person>[] = [
		{ key: 'name', header: 'Name', width: pixel(160) },
		{ key: 'id', header: 'Id', width: pixel(160) }
	];
</script>

{#snippet expandedRow(person: Person)}
	<div>{`${person.name} details`}</div>
{/snippet}

{#snippet nestedCell()}
	<Table>
		<TableHeader>
			<TableRow isHeaderRow>
				<TableHeaderCell>Inner</TableHeaderCell>
			</TableRow>
		</TableHeader>
		<TableFooter>
			<TableRow>
				<TableCell>Inner total</TableCell>
			</TableRow>
		</TableFooter>
	</Table>
{/snippet}

{#if mode === 'data'}
	<Table {data} columns={baseColumns} idKey="id" {isStriped} />
{:else if mode === 'expansion'}
	<Table data={people} columns={baseColumns} idKey="id" isStriped plugins={{ expansion }} />
{:else if mode === 'pinned'}
	<Table
		data={people}
		columns={pinnedColumns}
		idKey="id"
		isStriped
		plugins={{ stickyColumns: sticky }}
	/>
{:else if mode === 'children-list'}
	<Table isStriped>
		<TableHeader>
			<TableRow isHeaderRow>
				<TableHeaderCell>Name</TableHeaderCell>
			</TableRow>
		</TableHeader>
		<TableBody>
			<TableRow>
				<TableCell>Ada</TableCell>
			</TableRow>
			{#if showBo}
				<TableRow>
					<TableCell>Bo</TableCell>
				</TableRow>
			{/if}
			<TableRow>
				<TableCell>Cy</TableCell>
			</TableRow>
		</TableBody>
		<TableFooter>
			<TableRow>
				<TableCell>Total</TableCell>
			</TableRow>
		</TableFooter>
	</Table>
{:else if mode === 'children-footer'}
	<Table isStriped>
		<TableHeader>
			<TableRow isHeaderRow>
				<TableHeaderCell>Name</TableHeaderCell>
			</TableRow>
		</TableHeader>
		<TableBody>
			<TableRow>
				<TableCell>Ada</TableCell>
			</TableRow>
		</TableBody>
		<TableFooter>
			<TableRow>
				<TableCell>Subtotal</TableCell>
			</TableRow>
			<TableRow>
				<TableCell>Total</TableCell>
			</TableRow>
		</TableFooter>
	</Table>
{:else if mode === 'nested'}
	<Table
		data={[{ id: 'a', name: 'Ada' }]}
		idKey="id"
		isStriped
		columns={[{ key: 'name', header: 'Name', renderCell: nestedCell }]}
	/>
{:else if mode === 'standalone'}
	<table>
		<TableBody>
			<TableRow>
				<TableCell>Ada</TableCell>
			</TableRow>
		</TableBody>
	</table>
{:else}
	<Table data={people} columns={baseColumns} idKey="id" isStriped />
	<Table data={people} columns={baseColumns} idKey="id" />
{/if}
