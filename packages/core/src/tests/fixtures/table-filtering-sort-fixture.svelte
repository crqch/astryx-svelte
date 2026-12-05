<script lang="ts">
	import Table from '$lib/components/table/table.svelte';
	import type { TableColumn } from '$lib/components/table/table-types.js';
	import {
		useTableFiltering,
		type TableFilterState,
		type TableFilterValue
	} from '$lib/components/table/plugins/filtering/use-table-filtering.js';
	import {
		useTableSortable,
		type TableSortState
	} from '$lib/components/table/plugins/sortable/use-table-sortable.js';
	import Self from './table-filtering-sort-fixture.svelte';
	import { searchConfig, testData, type TestRow } from './table-filtering-fixture.svelte';

	interface Props {
		nested?: boolean;
	}

	const { nested = false }: Props = $props();

	let sort = $state<TableSortState>([]);
	let filters = $state<TableFilterState>({});

	const sortPlugin = useTableSortable<TestRow>(() => ({
		sort,
		onSortChange: (next) => (sort = next)
	}));

	const filterPlugin = useTableFiltering<TestRow>(() => ({
		filters,
		onFilterChange: (key: string, value: TableFilterValue | null) => {
			if (value == null) {
				const { [key]: _removed, ...next } = filters;
				filters = next;
				return;
			}
			filters = { ...filters, [key]: value };
		},
		variant: 'popover',
		searchConfig
	}));

	const columns: TableColumn<TestRow>[] = [
		{ key: 'name', header: 'Name', filter: 'name', sortable: true }
	];

	interface OuterRow extends Record<string, unknown> {
		id: string;
		label: string;
	}
</script>

{#snippet nestedCell()}
	<Self />
{/snippet}

{#if nested}
	<Table
		data={[{ id: 'outer', label: 'Outer' }] as OuterRow[]}
		columns={[
			{ key: 'label', header: 'Label' },
			{ key: 'nested', header: 'Nested', renderCell: nestedCell }
		]}
		idKey="id"
	/>
{:else}
	<Table
		data={testData}
		{columns}
		idKey="id"
		plugins={{ sort: sortPlugin, filter: filterPlugin }}
	/>
{/if}
