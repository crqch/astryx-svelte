<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { ListEdge } from './list-context.svelte.js';

	export interface ListEdgeScopeProps {
		/** The row edge treatment to apply inside this scope. */
		edge: ListEdge;
		children: Snippet;
	}
</script>

<script lang="ts">
	import { setListContext, useList } from './list-context.svelte.js';

	/**
	 * Sets the row edge treatment of the List items inside it, in place of their
	 * List's `edge`; internal. Markdown's task lists use it with `flush` so the
	 * rows of the CheckboxList they render fit its column, as Markdown's other
	 * lists do. Outside a List it changes nothing.
	 *
	 * Ported from Astryx's `ListEdgeScope` in `List/ListContext.tsx`.
	 */
	let { edge, children }: ListEdgeScopeProps = $props();

	const list = useList();
	if (list != null) {
		setListContext(() => ({
			...list(),
			edge
		}));
	}
</script>

{@render children()}
