<script lang="ts" module>
	import type { TopNavRenderMode } from '$lib/components/top-nav/top-nav-render-context.svelte.js';
</script>

<script lang="ts">
	import TopNavMegaMenu from '$lib/components/top-nav/top-nav-mega-menu.svelte';
	import TopNavMegaMenuFeaturedCard from '$lib/components/top-nav/top-nav-mega-menu-featured-card.svelte';
	import TopNavMegaMenuItem from '$lib/components/top-nav/top-nav-mega-menu-item.svelte';
	import TopNavRenderScope from '$lib/components/top-nav/top-nav-render-scope.svelte';

	/**
	 * `<TopNavMegaMenu>` with its `items` and `featured` slots described as data,
	 * plus a standalone-item mode for upstream's `TopNavMegaMenuItem` describe.
	 *
	 * `mode` stands in for `<TopNavRenderContext value="drawer">`: the context
	 * object is public on both sides, but React scopes it with an element and
	 * Svelte needs a component boundary, which `TopNavRenderScope` is.
	 */
	interface Props {
		/** Publishes `TopNavRenderContext` above the menu. */
		mode?: TopNavRenderMode;
		/** Props for `<TopNavMegaMenu>` (`label`, rest props). */
		menu?: Record<string, unknown>;
		/** One `<TopNavMegaMenuItem>` per entry, filling the `items` slot. */
		items?: Record<string, unknown>[];
		/** `featured` slot — a `<span>` with this text and optional testid. */
		featured?: { text: string; testid?: string };
		/** `featured` slot as a `<TopNavMegaMenuFeaturedCard>`. */
		featuredCard?: { title: string; linkLabel?: string; linkHref?: string };
		/** A standalone `<TopNavMegaMenuItem>`, rendered with no menu around it. */
		item?: Record<string, unknown>;
		/**
		 * A second `<TopNavMegaMenu>` beside the first. The one shape the fixture
		 * could not already express, and it exists for exactly one upstream case —
		 * `opening a sibling mega menu closes the pinned menu through the native
		 * auto-popover stack`, which renders two menus in one fragment.
		 */
		sibling?: { menu: Record<string, unknown>; items?: Record<string, unknown>[] };
	}

	const { mode, menu, items, featured, featuredCard, item, sibling }: Props = $props();
</script>

{#snippet itemsSlot()}
	{#each items ?? [] as spec, i (i)}
		<TopNavMegaMenuItem {...spec} title={spec.title as string} />
	{/each}
{/snippet}

{#snippet featuredSlot()}
	{#if featuredCard}
		<TopNavMegaMenuFeaturedCard
			title={featuredCard.title}
			linkLabel={featuredCard.linkLabel}
			linkHref={featuredCard.linkHref}
		/>
	{:else}
		<span data-testid={featured?.testid}>{featured?.text}</span>
	{/if}
{/snippet}

{#snippet siblingItemsSlot()}
	{#each sibling?.items ?? [] as spec, i (i)}
		<TopNavMegaMenuItem {...spec} title={spec.title as string} />
	{/each}
{/snippet}

{#snippet body()}
	{#if item}
		<TopNavMegaMenuItem {...item} title={item.title as string} />
	{:else if menu}
		<TopNavMegaMenu
			{...menu}
			label={menu.label as string}
			items={items ? itemsSlot : undefined}
			featured={featured || featuredCard ? featuredSlot : undefined}
		/>
		{#if sibling}
			<TopNavMegaMenu
				{...sibling.menu}
				label={sibling.menu.label as string}
				items={sibling.items ? siblingItemsSlot : undefined}
			/>
		{/if}
	{/if}
{/snippet}

{#if mode}
	<TopNavRenderScope {mode}>{@render body()}</TopNavRenderScope>
{:else}
	{@render body()}
{/if}
