<script lang="ts" generics="T extends Record<string, unknown> = Record<string, unknown>">
	import Table from '$lib/components/table/table.svelte';
	import type { TableColumn } from '$lib/components/table/table-types.js';

	interface Props {
		data: T[];
		columns: TableColumn<T>[];
	}

	const { data, columns }: Props = $props();
</script>

<Table aria-label="Orders" {data} {columns} />
<h2 id="refunds-title">Refunds</h2>
<Table aria-labelledby="refunds-title" {data} {columns} />
<h2 id="returns-title">Returns</h2>
<Table aria-label="Ignored label" aria-labelledby="returns-title" {data} {columns} />
<Table {data} {columns} />
