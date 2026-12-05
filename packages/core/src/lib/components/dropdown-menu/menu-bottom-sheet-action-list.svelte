<script lang="ts" module>
	import type { DropdownMenuItemData, DropdownMenuOption } from './dropdown-menu-types.js';

	export interface MenuBottomSheetActionListProps {
		items: DropdownMenuOption[];
		onSelect: (item: DropdownMenuItemData, event: MouseEvent) => void;
		/** `title` is the label's text, also for a label that is not a string. */
		onOpenSubmenu: (item: DropdownMenuItemData, title?: string) => void;
	}
</script>

<script lang="ts">
	import Divider from '../divider/divider.svelte';
	import Heading from '../heading/heading.svelte';
	import Icon from '../icon/icon.svelte';
	import List from '../list/list.svelte';
	import ListItem from '../list/list-item.svelte';
	import {
		getInteractionModality,
		trackInteractionModality
	} from '../../utils/interaction-modality.js';
	import { rtlStyles } from '../../utils/rtl.stylex.js';
	import { visibleText } from './visible-text.js';
	import {
		menuBottomSheetActionListAttrs,
		menuBottomSheetDestructiveActionStyle,
		menuBottomSheetDividerStyle,
		menuBottomSheetSectionAttrs,
		menuBottomSheetSectionHeadingStyle,
		menuBottomSheetStructuralItemAttrs
	} from './menu-bottom-sheet-action-list.stylex.js';

	/**
	 * Ported from Astryx's `DropdownMenu/MenuBottomSheetActionList.tsx`.
	 *
	 * The touch-friendly action list shared by the menu family's sheet
	 * presentations. Rows are `ListItem` actions at `spacious` density; a
	 * divider or a titled section is a structural `<li>` around the row or the
	 * nested list, so the list keeps a semantic child structure.
	 *
	 * Upstream runs its `useMenuPress` press model over this list. This port
	 * does not wire it here: `List` owns its root `<ul>`, so there is no element
	 * to spread `menuProps` on without a wrapper that changes the sheet's
	 * layout. The rows act on click and the pointer blur mirrors the visible
	 * half: a pointer activation does not leave a focus ring on the row. The
	 * popover presentations carry the press model.
	 */
	const { items, onSelect, onOpenSubmenu }: MenuBottomSheetActionListProps = $props();

	const labelIdPrefix = $props.id();

	$effect(() => {
		trackInteractionModality();
	});

	const listAttrs = menuBottomSheetActionListAttrs();
	const structuralAttrs = menuBottomSheetStructuralItemAttrs();
	const sectionAttrs = menuBottomSheetSectionAttrs();

	function itemKey(item: DropdownMenuItemData, index: number): string {
		return `item-${item.id ?? index}`;
	}

	function activate(
		item: DropdownMenuItemData,
		event: MouseEvent,
		labelId?: string,
		hasNodeLabel = false
	): void {
		if (item.isDisabled) {
			return;
		}
		if (getInteractionModality() === 'pointer') {
			(event.currentTarget as HTMLElement | null)?.blur();
		}
		if (item.items != null && item.items.length > 0) {
			const labelElement =
				hasNodeLabel && labelId != null && event.currentTarget instanceof Element
					? event.currentTarget.ownerDocument.getElementById(labelId)
					: null;
			onOpenSubmenu(
				item,
				typeof item.label === 'string'
					? item.label
					: labelElement != null
						? visibleText(labelElement)
						: undefined
			);
		} else {
			onSelect(item, event);
		}
	}

	function hasSubmenu(item: DropdownMenuItemData): boolean {
		return item.items != null && item.items.length > 0;
	}

	function optionKey(option: DropdownMenuOption, index: number): string {
		if ('type' in option) {
			return option.type === 'divider' ? `divider-${index}` : `section-${option.id ?? index}`;
		}
		return itemKey(option, index);
	}
</script>

{#snippet actionRow(item: DropdownMenuItemData, index: number, rowPath = String(index))}
	{#if hasSubmenu(item)}
		{@const labelId = `${labelIdPrefix}-label-${rowPath}`}
		{@const hasNodeLabel = typeof item.label !== 'string'}
		{#snippet nodeLabel()}
			{#if typeof item.label === 'string'}
				{item.label}
			{:else}
				<span id={labelId}>{@render item.label()}</span>
			{/if}
		{/snippet}
		{#snippet chevron()}
			<Icon icon="chevronRight" size="sm" color="secondary" xstyle={rtlStyles.mirror} />
		{/snippet}
		{#snippet start()}
			{#if item.icon != null}
				{#if typeof item.icon === 'string'}
					<Icon
						icon={item.icon}
						size="sm"
						color={item.variant === 'destructive' ? 'error' : 'secondary'}
					/>
				{:else}
					{@render item.icon()}
				{/if}
			{/if}
		{/snippet}
		<ListItem
			label={hasNodeLabel ? nodeLabel : item.label}
			description={item.description}
			startContent={item.icon != null ? start : undefined}
			endContent={chevron}
			isDisabled={item.isDisabled}
			onclick={(event) => activate(item, event, labelId, hasNodeLabel)}
			xstyle={item.variant === 'destructive' ? menuBottomSheetDestructiveActionStyle : undefined}
		/>
	{:else}
		{#snippet start()}
			{#if item.icon != null}
				{#if typeof item.icon === 'string'}
					<Icon
						icon={item.icon}
						size="sm"
						color={item.variant === 'destructive' ? 'error' : 'secondary'}
					/>
				{:else}
					{@render item.icon()}
				{/if}
			{/if}
		{/snippet}
		<ListItem
			label={item.label}
			description={item.description}
			startContent={item.icon != null ? start : undefined}
			endContent={item.endContent}
			isDisabled={item.isDisabled}
			onclick={(event) => activate(item, event)}
			xstyle={item.variant === 'destructive' ? menuBottomSheetDestructiveActionStyle : undefined}
		/>
	{/if}
{/snippet}

{#snippet sectionItems(section: { items: DropdownMenuItemData[] }, sectionIndex: number)}
	<List density="spacious">
		{#each section.items as item, index (itemKey(item, index))}
			{@render actionRow(item, index, `${sectionIndex}-${index}`)}
		{/each}
	</List>
{/snippet}

<List density="spacious" {...listAttrs}>
	{#each items as option, index (optionKey(option, index))}
		{#if 'type' in option && option.type === 'divider'}
			<li role="presentation" {...structuralAttrs}>
				<Divider xstyle={menuBottomSheetDividerStyle} />
			</li>
		{:else if 'type' in option && option.type === 'section'}
			<li {...structuralAttrs}>
				<div role="group" aria-label={option.title} {...sectionAttrs}>
					{#if option.title}
						<Heading level={4} xstyle={menuBottomSheetSectionHeadingStyle}>{option.title}</Heading>
					{/if}
					{@render sectionItems(option, index)}
				</div>
			</li>
		{:else}
			{@render actionRow(option, index)}
		{/if}
	{/each}
</List>
