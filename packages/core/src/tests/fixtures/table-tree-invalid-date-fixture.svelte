<script lang="ts">
	import Table from '$lib/components/table/table.svelte';
	import type { TableColumn } from '$lib/components/table/table-types.js';
	import { useTableTreeData } from '$lib/components/table/plugins/tree/use-table-tree-data.js';
	import { useTableTreeState } from '$lib/components/table/plugins/tree/use-table-tree-state.svelte.js';

	interface EventRow extends Record<string, unknown> {
		id: string;
		when: Date;
		children?: EventRow[];
	}

	const rows: EventRow[] = [
		{
			id: 'broken',
			when: new Date('not a date'),
			children: [{ id: 'nested', when: new Date('2024-01-01T00:00:00Z') }]
		},
		{ id: 'valid', when: new Date('2024-03-01T00:00:00Z') }
	];

	const columns: TableColumn<EventRow>[] = [
		{ key: 'when', header: 'When' },
		{ key: 'id', header: 'ID' }
	];

	const { visibleData, treeConfig } = useTableTreeState<EventRow>(() => ({
		data: rows,
		idKey: 'id',
		defaultExpandedIds: ['broken']
	}));

	const tree = useTableTreeData<EventRow>(() => treeConfig);
</script>

<Table data={visibleData} {columns} idKey="id" plugins={{ tree }} />
