<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		TableRowPlacementContext,
		type TableRowPlacement
	} from './table-row-placement-context.svelte.js';

	interface Props {
		placement: TableRowPlacement;
		children: Snippet;
	}

	let { placement, children }: Props = $props();

	TableRowPlacementContext.set(() => placement);
</script>

{@render children()}
