<script lang="ts" module>
	import type { Snippet } from 'svelte';

	export interface NavHeadingMenuHostScopeProps {
		children: Snippet;
	}
</script>

<script lang="ts">
	import { setNavHeadingMenuHostContext } from './nav-menu-context.svelte.js';

	/**
	 * Internal — publishes `NavHeadingMenuHostContext` (`true`) to a wrapped
	 * `menu` inside `SideNavHeading` or `TopNavHeading`, so a `NavHeadingMenu`
	 * placed there renders `role="none"` instead of nesting a second `role="menu"`.
	 */
	let { children }: NavHeadingMenuHostScopeProps = $props();

	setNavHeadingMenuHostContext(true);
</script>

{@render children()}
