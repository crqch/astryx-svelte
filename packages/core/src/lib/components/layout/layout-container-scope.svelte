<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { LayoutContainer } from './layout-container-context.svelte.js';

	export interface LayoutContainerScopeProps {
		container: LayoutContainer;
		children: Snippet;
	}
</script>

<script lang="ts">
	import { LayoutContainerContext } from './layout-container-context.svelte.js';

	const { container, children }: LayoutContainerScopeProps = $props();

	LayoutContainerContext.set(() => container);
</script>

{@render children()}
