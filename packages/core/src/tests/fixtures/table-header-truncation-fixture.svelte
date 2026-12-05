<script lang="ts" module>
	import type { PowerSearchConfig } from '$lib/components/power-search/types.js';
	import type { TableTextOverflow } from '$lib/components/table/table.svelte';

	export const HEADING = 'Pending payout this quarter';
	export const DEPARTMENT = 'Department of the employee';

	export type TruncationFixtureMode =
		| 'sortable'
		| 'plain'
		| 'plain-cell'
		| 'selectable'
		| 'field'
		| 'portal'
		| 'field-short'
		| 'inline-filter';
</script>

<script lang="ts">
	import Table from '$lib/components/table/table.svelte';
	import type { TableColumn } from '$lib/components/table/table-types.js';
	import {
		useTableSortable,
		type TableSortState
	} from '$lib/components/table/plugins/sortable/use-table-sortable.js';
	import { useTableSelection } from '$lib/components/table/plugins/selection/use-table-selection.js';
	import { useTableSelectionState } from '$lib/components/table/plugins/selection/use-table-selection-state.svelte.js';
	import {
		useTableFiltering,
		type TableFilterState,
		type TableFilterValue
	} from '$lib/components/table/plugins/filtering/use-table-filtering.js';

	interface PayoutRow extends Record<string, unknown> {
		payout: string;
	}

	interface SelectableRow extends Record<string, unknown> {
		id: string;
		payout: string;
	}

	interface DepartmentRow extends Record<string, unknown> {
		id: string;
		department: string;
	}

	interface Props {
		mode: TruncationFixtureMode;
		textOverflow?: TableTextOverflow;
	}

	const { mode, textOverflow = 'truncate' }: Props = $props();

	const rows: PayoutRow[] = [{ payout: '$1,200' }];
	const selectionRows: SelectableRow[] = [{ id: 'a', payout: '$1,200' }];
	const departmentRows: DepartmentRow[] = [{ id: '1', department: 'ops' }];

	const departmentConfig: PowerSearchConfig = {
		name: 'people',
		fields: [
			{
				key: 'department',
				label: DEPARTMENT,
				defaultOperator: 'is',
				operators: [
					{
						key: 'is',
						label: 'is',
						value: {
							type: 'enum',
							values: [
								{ value: 'ops', label: 'Ops' },
								{ value: 'design', label: 'Design and research' }
							]
						}
					}
				]
			}
		]
	};

	let sort = $state<TableSortState>([]);
	const sortPlugin = useTableSortable<PayoutRow>(() => ({
		sort,
		onSortChange: (next) => (sort = next)
	}));

	let selectedKeys = $state(new Set<string>());
	const { selectionConfig } = useTableSelectionState<SelectableRow>(() => ({
		data: selectionRows,
		idKey: 'id',
		selectedKeys,
		setSelectedKeys: (next) => (selectedKeys = next)
	}));
	const selectionPlugin = useTableSelection<SelectableRow>(() => selectionConfig);

	let filters = $state<TableFilterState>({ department: 'ops' });
	const filterPlugin = useTableFiltering<DepartmentRow>(() => ({
		filters,
		onFilterChange: (key: string, value: TableFilterValue | null) => {
			if (value == null) {
				const { [key]: _removed, ...next } = filters;
				filters = next;
				return;
			}
			filters = { ...filters, [key]: value };
		},
		variant: 'inline',
		searchConfig: departmentConfig
	}));

	function attachToBody(node: HTMLElement): () => void {
		document.body.appendChild(node);
		return () => {
			node.remove();
		};
	}

	const departmentColumns: TableColumn<DepartmentRow>[] = [
		{ key: 'department', header: DEPARTMENT, filter: 'department' }
	];
	const sortableColumns: TableColumn<PayoutRow>[] = [
		{ key: 'payout', header: HEADING, sortable: true }
	];
	const plainColumns: TableColumn<PayoutRow>[] = [{ key: 'payout', header: HEADING }];
	const selectionColumns: TableColumn<SelectableRow>[] = [{ key: 'payout', header: 'Payout' }];
</script>

{#snippet plainPayoutCell(row: PayoutRow)}
	{row.payout}
{/snippet}

{#snippet headerWithField()}
	<span>{HEADING} <input aria-label="Filter payouts" /></span>
{/snippet}

{#snippet headerWithPortal()}
	<span>
		{HEADING}
		<button type="button" {@attach attachToBody}>Apply filter</button>
	</span>
{/snippet}

{#snippet shortHeaderWithField()}
	<span>Payout <input aria-label="Filter payouts" /></span>
{/snippet}

{#if mode === 'sortable'}
	<Table {textOverflow} data={rows} columns={sortableColumns} plugins={{ sort: sortPlugin }} />
{:else if mode === 'plain'}
	<Table {textOverflow} data={rows} columns={plainColumns} />
{:else if mode === 'plain-cell'}
	<Table
		{textOverflow}
		data={rows}
		columns={[{ key: 'payout', header: HEADING, renderCell: plainPayoutCell }]}
	/>
{:else if mode === 'selectable'}
	<Table
		textOverflow="truncate"
		data={selectionRows}
		columns={selectionColumns}
		idKey="id"
		plugins={{ selection: selectionPlugin }}
	/>
{:else if mode === 'field'}
	<Table
		textOverflow="truncate"
		data={rows}
		columns={[{ key: 'payout', header: headerWithField }]}
	/>
{:else if mode === 'portal'}
	<Table
		textOverflow="truncate"
		data={rows}
		columns={[{ key: 'payout', header: headerWithPortal }]}
	/>
{:else if mode === 'field-short'}
	<Table
		textOverflow="truncate"
		data={rows}
		columns={[{ key: 'payout', header: shortHeaderWithField }]}
	/>
{:else}
	<Table
		textOverflow="truncate"
		data={departmentRows}
		columns={departmentColumns}
		idKey="id"
		plugins={{ filter: filterPlugin }}
	/>
{/if}
