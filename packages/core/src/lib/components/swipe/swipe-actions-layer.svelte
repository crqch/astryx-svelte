<script lang="ts">
	import { untrack } from 'svelte';
	import { cx } from '../../internal/sx.js';
	import { themeProps } from '../../internal/theme-props.js';
	import type { SwipeEntry, SwipeLayerProps } from './swipe-host.js';
	import {
		swipeEntryAttrs,
		swipePanelAttrs,
		swipeTrackAttrs,
		type SwipeSide
	} from './swipe-actions-layer.stylex.js';
	import { isSwipeOpen, useSwipeAction } from './use-swipe-action.svelte.js';

	/** A row's actions as their ids, side by side: what tells a change of actions. */
	function idsKeyOf(
		leading: ReadonlyArray<SwipeEntry>,
		trailing: ReadonlyArray<SwipeEntry>
	): string {
		const ids = (entries: ReadonlyArray<SwipeEntry>) =>
			entries.map((entry) => entry.id ?? '').join('\u0000');
		return `${ids(leading)}\u0001${ids(trailing)}`;
	}

	/**
	 * The swipe half of a row with swipe actions: both panels, rendered into the
	 * root the row owns, and the gesture that drives that root.
	 *
	 * Ported from Astryx's `Swipe/SwipeActionsLayer.tsx`.
	 */
	let { onBridge, leading, trailing, behavior, itemKey }: SwipeLayerProps = $props();

	function outermostOf(side: SwipeSide): SwipeEntry | undefined {
		const entries = side === 'leading' ? leading : trailing;
		return entries[entries.length - 1];
	}

	const swipe = useSwipeAction({
		behavior: () => behavior,
		sides: () => ({ leading: leading.length, trailing: trailing.length }),
		// A disabled outermost entry cannot fire, so a full swipe never confirms
		// toward it.
		canConfirm: (side) => {
			const entry = outermostOf(side);
			return entry != null && entry.isDisabled !== true;
		},
		fireOutermost: (side) => {
			const entry = outermostOf(side);
			if (entry == null || entry.isDisabled === true) {
				return false;
			}
			void entry.onActivate({ id: entry.id ?? '', itemKey });
			return entry.hasRemoval === true;
		}
	});

	// Publishes the layer's key handler to the row's bridge and clears it when
	// the layer leaves.
	$effect(() => {
		onBridge?.({ onKeyDown: swipe.onKeyDown });
		return () => onBridge?.(null);
	});

	// A new swipe value with the same ids keeps the row as it is. One with
	// other ids shows other actions, so an open row closes.
	const idsKey = $derived(idsKeyOf(leading, trailing));
	let prevIdsKey = untrack(() => idsKey);
	$effect(() => {
		if (prevIdsKey !== idsKey) {
			prevIdsKey = idsKey;
			swipe.close();
		}
	});

	// Open from the release that opens it (`isSwipeOpen`), as UIKit counts it:
	// an entry the finger can see while the row springs open is tappable.
	const isOpen = $derived(isSwipeOpen(swipe.state));
</script>

{#snippet swipePanel(side: SwipeSide, entries: ReadonlyArray<SwipeEntry>)}
	{@const outer = entries[entries.length - 1]}
	{@const isCommit = behavior === 'commit'}
	{@const isLive = isOpen && swipe.state.side === side && !isCommit}
	{@const refs = swipe.panelRefs[side]}
	{@const cover = swipe.state.cover}
	{@const coverIndex =
		swipe.state.side === side && cover != null && cover < entries.length ? cover : null}
	{@const panelTheme = themeProps('item-swipe-panel', { side })}
	{@const panelAttrs = swipePanelAttrs()}
	{@const fillVariant = (coverIndex != null ? entries[coverIndex] : outer).variant ?? 'accent'}
	{@const trackAttrs = swipeTrackAttrs(side, coverIndex != null, fillVariant)}
	<!--
		A side's panel: entries as real buttons under `reveal`, presentational
		blocks under `commit`. Out of the accessibility tree and the tab order
		except while the row is open on its side, so the row keeps one tab stop
		and the other side's entries are never reached.
	-->
	<div
		{@attach refs.panel}
		data-swipe-panel={side}
		inert={isLive ? undefined : true}
		aria-hidden={isCommit ? true : undefined}
		class={panelAttrs.class}
		style={panelAttrs.style}
	>
		<div {...panelTheme} class={cx(panelTheme.class, trackAttrs.class)} style={trackAttrs.style}>
			{#each entries as entry, index (entry.id ?? entry.label)}
				{@const variant = entry.variant ?? 'accent'}
				{@const key = entry.id ?? entry.label}
				{@const isOuter = entry === outer}
				{@const isDisabled = entry.isDisabled === true}
				{@const isCovered = coverIndex != null && index !== coverIndex}
				{@const entryTheme = themeProps('item-swipe-action', { variant })}
				{@const entryAttrs = swipeEntryAttrs({
					variant,
					isDisabled,
					isCovered,
					isOuter,
					side,
					isInteractive: !isCommit
				})}
				{#if isCommit}
					<span
						{@attach isOuter ? refs.outer : refs.entry(key)}
						{...entryTheme}
						class={cx(entryTheme.class, entryAttrs.class)}
						style={entryAttrs.style}
					>
						{#if entry.icon}{@render entry.icon()}{/if}<span>{entry.label}</span>
					</span>
				{:else}
					<button
						{@attach isOuter ? refs.outer : refs.entry(key)}
						type="button"
						aria-disabled={isDisabled ? true : undefined}
						onclick={isDisabled
							? (event) => {
									event.preventDefault();
									event.stopPropagation();
								}
							: () =>
									swipe.activateEntry(
										() => {
											void entry.onActivate({ id: entry.id ?? '', itemKey });
										},
										entry.hasRemoval === true,
										index
									)}
						onkeydown={isDisabled
							? (event) => {
									if (event.key === 'Enter' || event.key === ' ') {
										event.preventDefault();
									}
								}
							: undefined}
						{...entryTheme}
						class={cx(entryTheme.class, entryAttrs.class)}
						style={entryAttrs.style}
					>
						{#if entry.icon}{@render entry.icon()}{/if}<span>{entry.label}</span>
					</button>
				{/if}
			{/each}
		</div>
	</div>
{/snippet}

{#if leading.length > 0}{@render swipePanel('leading', leading)}{/if}
{#if trailing.length > 0}{@render swipePanel('trailing', trailing)}{/if}
