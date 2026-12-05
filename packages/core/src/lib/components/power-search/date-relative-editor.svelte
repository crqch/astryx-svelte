<script lang="ts" module>
	import type { DateRelativeOperatorValue, FilterValue } from './types.js';

	export interface DateRelativeEditorProps {
		operatorValue: DateRelativeOperatorValue;
		filterValue: FilterValue | undefined;
		onChange: (value: FilterValue, shouldSave?: boolean) => void;
	}
</script>

<script lang="ts">
	import Selector from '../selector/selector.svelte';
	import { useTranslator } from '../../i18n/use-translator.svelte.js';
	import { buildSheetRelativeDateOptions } from './power-search-sheet-text.js';

	/**
	 * Ported from `DateRelativeEditor` in Astryx's `PowerSearchValueEditor.tsx`.
	 *
	 * One of the three editors that pass `shouldSave = true`, so choosing an
	 * option applies the filter without a further click on Apply.
	 */

	const { operatorValue, filterValue, onChange }: DateRelativeEditorProps = $props();

	const t = useTranslator();

	const currentValue = $derived(
		filterValue?.type === 'date_relative' ? filterValue.value : undefined
	);

	const options = $derived(buildSheetRelativeDateOptions(operatorValue, t));
</script>

<Selector
	label={t('@astryx.powersearch.valueEditor.relativeDate')}
	isLabelHidden
	{options}
	value={currentValue}
	onChange={(value: string) => {
		onChange({ type: 'date_relative', value }, true);
	}}
/>
