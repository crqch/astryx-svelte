<script lang="ts" module>
	import type { Snippet } from 'svelte';

	export interface TopNavMegaMenuCloseScopeProps {
		close: () => void;
		children: Snippet;
	}
</script>

<script lang="ts">
	import { setTopNavMegaMenuClose } from './top-nav-context.svelte.js';

	/**
	 * Internal — publishes `TopNavMegaMenuCloseContext` to the desktop mega-menu
	 * panel's content so links/items can dismiss it on keyboard, touch, or pen picks.
	 */
	let { close, children }: TopNavMegaMenuCloseScopeProps = $props();

	setTopNavMegaMenuClose(() => close);
</script>

{@render children()}
