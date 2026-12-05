<script lang="ts">
	import { cx } from '../../internal/sx.js';
	import { themeProps } from '../../internal/theme-props.js';
	import { useTranslator } from '../../i18n/use-translator.svelte.js';
	import {
		useScrollableArea,
		type ScrollableElementProps
	} from '../../hooks/use-scrollable-area.svelte.js';
	import { scrollEdgeFadeStyles } from '../../hooks/scroll-edge-fade.svelte.js';
	import { TableNameContext } from './table-name-context.svelte.js';
	import { tableScrollWrapperXstyle } from './table-scroll-wrapper.stylex.js';
	import type { TableScrollWrapperProps } from './table-types.js';

	/**
	 * The horizontal scroll container `Table` hands to `BaseTable` as its
	 * `scrollWrapper`, ported from the private `TableScrollWrapper` in Astryx's
	 * `Table/Table.tsx`. Module-private upstream, so it is not on the barrel here
	 * either.
	 */
	const {
		children,
		htmlProps,
		xstyle: pluginStyles,
		beforeTable,
		afterTable
	}: TableScrollWrapperProps = $props();

	const t = useTranslator();
	const tableName = TableNameContext.getOr(() => null);
	const nameValue = $derived(tableName());
	const labelledBy = $derived(nameValue?.labelledBy);
	const label = $derived(
		labelledBy != null ? undefined : (nameValue?.label ?? t('@astryx.table.label'))
	);

	const scrollArea = useScrollableArea(() => ({
		axis: 'inline',
		keyboardAccess: { owner: 'content' },
		overscroll: 'contain'
	}));

	const theme = themeProps('table-scroll-wrapper');

	const viewportProps = $derived.by(() => {
		const {
			class: pluginClassName,
			style: pluginStyle,
			...restHtmlProps
		} = (htmlProps ?? {}) as Record<string, unknown>;
		const hasScrollable =
			scrollArea.state.inline.isScrollable || scrollArea.state.block.isScrollable;
		const fadeStyle = scrollEdgeFadeStyles(scrollArea.state.inline);
		return scrollArea.getViewportProps<HTMLDivElement>({
			role: 'group',
			'aria-label': label,
			// A plugin's explicit name stays authoritative (Table FR1).
			'aria-labelledby': restHtmlProps['aria-label'] == null ? labelledBy : undefined,
			...(hasScrollable ? { tabindex: 0 } : {}),
			// Reads the corner its container publishes (scrollWrapperStyles).
			'data-container-corner': '',
			...(restHtmlProps as ScrollableElementProps<HTMLDivElement>),
			xstyle: tableScrollWrapperXstyle(pluginStyles, false, fadeStyle),
			class: cx(theme.class, pluginClassName as string | undefined),
			style: pluginStyle as string | undefined
		});
	});

	// The table's direct parent never scrolls: the wrapper is the one viewport.
	// An inline style keeps an unlayered host rule from making the inner box scroll.
	const contentProps = $derived(
		scrollArea.getContentProps<HTMLDivElement>({
			style: 'overflow: visible'
		})
	);
</script>

<div {...viewportProps}>
	<div {...contentProps}>
		{#if beforeTable}{@render beforeTable()}{/if}
		{@render children()}
		{#if afterTable}{@render afterTable()}{/if}
	</div>
</div>
