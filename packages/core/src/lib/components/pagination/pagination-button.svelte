<script lang="ts" module>
	import type { ButtonProps } from '../button/button.svelte';

	export interface PaginationButtonProps extends ButtonProps {
		isCurrent?: boolean;
		rowEnd?: 'first' | 'last';
	}
</script>

<script lang="ts">
	import { createAttachmentKey, type Attachment } from 'svelte/attachments';
	import { cx } from '../../internal/sx.js';
	import { themeProps } from '../../internal/theme-props.js';
	import Button from '../button/button.svelte';

	const {
		isCurrent = false,
		rowEnd,
		class: className,
		onfocus,
		onblur,
		...rest
	}: PaginationButtonProps = $props();

	// Button replaces the element when the control starts or stops being a link.
	// Carry focus onto the replacement element if the outgoing node was focused
	// when removed and focus fell to the page.
	let outgoingFocusedNode: HTMLElement | null = null;
	let activeFocusedNode: HTMLElement | null = null;

	const focusAcrossSwap: Attachment<HTMLElement> = (node) => {
		const outgoing = outgoingFocusedNode;
		outgoingFocusedNode = null;
		const focusFell = document.activeElement === null || document.activeElement === document.body;
		if (outgoing !== null && outgoing !== node && !outgoing.isConnected && focusFell) {
			node.focus();
		}
		return () => {
			outgoingFocusedNode =
				document.activeElement === node || activeFocusedNode === node ? node : null;
			if (activeFocusedNode === node) {
				activeFocusedNode = null;
			}
		};
	};

	const itemTheme = $derived(
		themeProps('pagination-item', {
			selected: isCurrent ? 'selected' : null,
			// A theme that joins the controls into one strip reads the row's ends
			// here. A control with a tooltip renders its layer after it in the row,
			// so `:last-child` can miss the last control.
			first: rowEnd === 'first' ? 'first' : null,
			last: rowEnd === 'last' ? 'last' : null
		})
	);
</script>

<Button
	{...rest}
	{...itemTheme}
	class={cx(itemTheme.class, className)}
	onfocus={(e) => {
		activeFocusedNode = e.currentTarget;
		onfocus?.(e as Parameters<NonNullable<ButtonProps['onfocus']>>[0]);
	}}
	onblur={(e) => {
		if (activeFocusedNode === e.currentTarget) {
			activeFocusedNode = null;
		}
		onblur?.(e as Parameters<NonNullable<ButtonProps['onblur']>>[0]);
	}}
	{...{ [createAttachmentKey()]: focusAcrossSwap }}
/>
