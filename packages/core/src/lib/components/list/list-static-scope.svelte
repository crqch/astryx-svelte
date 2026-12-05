<script lang="ts" module>
	import type { Snippet } from 'svelte';

	export interface ListStaticScopeProps {
		children: Snippet;
	}
</script>

<script lang="ts">
	import { listStaticMark, setListStaticContext } from './list-context.svelte.js';

	/**
	 * Marks a List or CheckboxList inside as static (no swipe actions),
	 * letting outside counters paint beyond the inline edge. Internal,
	 * for Markdown lists.
	 */
	let { children }: ListStaticScopeProps = $props();

	setListStaticContext(() => listStaticMark());
</script>

{@render children()}
