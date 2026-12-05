<script lang="ts">
	import TooltipLayer from '../tooltip/tooltip-layer.svelte';
	import { useTooltip } from '../tooltip/use-tooltip.svelte.js';

	interface Props {
		id: string;
		message: string;
		messageID: string | undefined;
		rowElement: HTMLElement | null;
		inputElement: HTMLElement | null;
	}

	const { id, message, messageID, rowElement, inputElement }: Props = $props();

	const tooltip = useTooltip(() => ({
		id,
		placement: 'above' as const,
		// The container row is not naturally focusable; focusin bubbles up from the
		// native checkbox, so always attach focus listeners.
		focusTrigger: 'always' as const
	}));

	$effect.pre(() => {
		if (!rowElement) {
			return;
		}
		return tooltip.attachInteraction(rowElement);
	});

	$effect.pre(() => {
		if (!inputElement) {
			return;
		}
		return tooltip.attachPosition(inputElement);
	});
</script>

<TooltipLayer {tooltip}>
	<span id={messageID}>{message}</span>
</TooltipLayer>
