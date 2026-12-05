<script lang="ts">
	import Table from '$lib/components/table/table.svelte';
	import TableHeader from '$lib/components/table/table-header.svelte';
	import TableBody from '$lib/components/table/table-body.svelte';
	import TableRow from '$lib/components/table/table-row.svelte';
	import TableHeaderCell from '$lib/components/table/table-header-cell.svelte';
	import TableCell from '$lib/components/table/table-cell.svelte';
	import type { TableTextOverflow } from '$lib/components/table/table.svelte';

	interface Props {
		textOverflow?: TableTextOverflow;
		header?: string;
		cell?: string;
	}

	const { textOverflow, header = 'Jobs', cell = '9,804' }: Props = $props();
</script>

<Table {textOverflow}>
	<TableHeader>
		<TableRow>
			<TableHeaderCell>{header}</TableHeaderCell>
		</TableRow>
	</TableHeader>
	<TableBody>
		<TableRow>
			<TableCell>{cell}</TableCell>
		</TableRow>
	</TableBody>
</Table>
