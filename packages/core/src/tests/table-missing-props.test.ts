/** PORTS: Table/TableSelectionToolbar.missingSelection.test.tsx */

import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import TableSelectionToolbar from '$lib/components/table/table-selection-toolbar.svelte';

/**
 * Ported from Astryx's `Table/TableSelectionToolbar.missingSelection.test.tsx`
 * (dev-mode guard).
 *
 * Production-bundle tree-shaking (`NODE_ENV='production'` + esbuild bundle
 * check) is React/tsup-specific; here we verify that rendering
 * `TableSelectionToolbar` in `svelte/server` without `selection` throws the
 * standardized `devPropError` naming the component, prop, and fix.
 */
describe('TableSelectionToolbar without its required prop', () => {
	it('names the prop and the fix', () => {
		expect(() => render(TableSelectionToolbar, { props: {} as never }).body).toThrow(
			'TableSelectionToolbar: `selection` is required: the state from useTableSelectionState(), for example selection={selection}.'
		);
	});
});
