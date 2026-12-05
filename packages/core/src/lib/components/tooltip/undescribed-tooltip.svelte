<script lang="ts" module>
	import type { Snippet } from 'svelte';

	export interface UndescribedTooltipProps {
		anchor: HTMLElement | null;
		content: string | number | Snippet;
		onHide: () => void;
	}
</script>

<script lang="ts">
	import TooltipLayer from './tooltip-layer.svelte';
	import { useTooltip } from './use-tooltip.svelte.js';

	/**
	 * A tooltip whose content is its anchor's own name (a cut Button label or
	 * table heading), so it adds no description. It is open while it is mounted;
	 * `onHide` closes it (Escape). Internal: the truncation tooltip module loads
	 * it with this module; the Tooltip entry does not export it.
	 */
	const { anchor, content, onHide }: UndescribedTooltipProps = $props();

	const id = $props.id();

	const tooltip = useTooltip(() => ({
		id,
		placement: 'above',
		isOpen: true,
		onHide
	}));

	$effect(() => {
		if (anchor == null) {
			return;
		}
		return tooltip.attachTrigger(anchor);
	});
</script>

<TooltipLayer {tooltip}>
	{#if typeof content === 'function'}{@render content()}{:else}{content}{/if}
</TooltipLayer>
