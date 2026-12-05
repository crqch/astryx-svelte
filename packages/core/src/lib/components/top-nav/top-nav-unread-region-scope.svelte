<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { StyleArg } from '../../internal/sx.js';

	export interface TopNavUnreadRegionScopeProps {
		style: StyleArg | null;
		children: Snippet;
	}
</script>

<script lang="ts">
	import { setTopNavUnreadRegionStyle } from './top-nav-render-context.svelte.js';

	/**
	 * Internal — publishes `TopNavUnreadRegionContext` to a subtree so `TopNav`
	 * can hide its desktop start/center regions before `AppShell` reads the window.
	 */
	let { style, children }: TopNavUnreadRegionScopeProps = $props();

	setTopNavUnreadRegionStyle(() => style);
</script>

{@render children()}
