<script lang="ts" module>
	export interface TreeExpanderProps {
		/** Row id for linking `aria-controls` to child rows. */
		rowId: string;
		/** Whether this row is currently expanded. */
		isExpanded: boolean;
		/** Toggle this row's expansion. */
		onToggle: () => void;
	}
</script>

<script lang="ts">
	import Icon from '../../../icon/icon.svelte';
	import { useTranslator } from '../../../../i18n/index.js';
	import { useTableContext } from '../../table-context.svelte.js';
	import { useTreeDomLinks } from './tree-context.svelte.js';
	import {
		treeChevronIconCollapsedStyle,
		treeChevronIconExpandedStyle,
		treeChevronIconStyle,
		treeExpanderButtonAttrs
	} from './tree.stylex.js';

	/**
	 * Ported from Astryx's `TreeExpander` in
	 * `Table/plugins/tree/useTableTreeData.tsx`, verbatim — the element, the
	 * `stopPropagation` (a row-level click handler from another plugin must not
	 * also fire), both ARIA attributes and the two translator keys are upstream's.
	 */
	let { rowId, isExpanded, onToggle }: TreeExpanderProps = $props();

	const t = useTranslator();
	const links = useTreeDomLinks();

	const tableContext = useTableContext();
	const isCompact = $derived(tableContext?.().density === 'compact');

	const buttonAttrs = $derived(treeExpanderButtonAttrs(isCompact));
	const chevronXstyle = $derived([
		treeChevronIconStyle,
		isExpanded ? treeChevronIconExpandedStyle : treeChevronIconCollapsedStyle
	]);

	function attachExpander(button: HTMLButtonElement): (() => void) | undefined {
		if (!links) {
			return undefined;
		}
		const id = rowId;
		links.expanders.set(id, button);
		const rowEl = button.closest('tr');
		if (rowEl) {
			links.syncRowAriaControls(rowEl);
		}
		return () => {
			if (links.expanders.get(id) === button) {
				links.expanders.delete(id);
			}
		};
	}
</script>

<button
	{@attach attachExpander}
	type="button"
	class={buttonAttrs.class}
	style={buttonAttrs.style}
	onclick={(e) => {
		e.stopPropagation();
		onToggle();
	}}
	aria-label={isExpanded ? t('@astryx.tableTree.collapseRow') : t('@astryx.tableTree.expandRow')}
	aria-expanded={isExpanded}
>
	<!--
		The rotation rides on the glyph rather than a wrapper span so the theme
		target reaches both the mark and its open/closed transform (#4838).
	-->
	<Icon icon="chevronRight" size="xsm" xstyle={chevronXstyle} />
</button>
