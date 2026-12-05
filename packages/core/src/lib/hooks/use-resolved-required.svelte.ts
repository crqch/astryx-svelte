import { useFormLayout } from '../components/form-layout/form-layout-context.svelte.js';

/**
 * Ported from Astryx's `hooks/useResolvedRequired.ts`.
 *
 * Resolves a field's effective *required* state for `aria-required`, honouring a
 * surrounding `FormLayout`'s `defaultOptionality`.
 *
 * Under `defaultOptionality="required"` a field is required unless it opts out
 * with `isOptional`. The visible indicator is suppressed for the unmarked
 * majority, so those fields must still expose `aria-required` — otherwise a
 * sighted user reads them as required (form-wide default, no indicator) while a
 * screen reader hears "not required". This closes that mismatch.
 *
 * Semantics only: this drives `aria-required`, never the native `required`
 * attribute, so a layout-level default cannot silently switch on browser
 * validation bubbles. `isOptional` takes precedence, matching `FieldLabel`.
 *
 * Takes and returns getters rather than values. Upstream re-runs on every
 * render, so reading `isRequired` once at init would freeze a field whose
 * required state changes — the failure `internal/contexts.svelte.ts` describes
 * for context, in the same shape.
 */
/** A field's resolved optionality: what it announces and what its label shows. */
export interface ResolvedOptionality {
	/** The field's `aria-required`. */
	readonly isRequired: boolean;
	/** The label shows the "Required" marker, which is part of its name. */
	readonly showsRequiredMarker: boolean;
	/** The label shows the "Optional" marker. */
	readonly showsOptionalMarker: boolean;
}

/**
 * Resolve a field's optionality against a surrounding `FormLayout`'s
 * `defaultOptionality`.
 */
export function useResolvedOptionality(params: {
	isRequired?: () => boolean;
	isOptional?: () => boolean;
}): () => ResolvedOptionality {
	const formLayout = useFormLayout();
	return () => {
		const isRequired = params.isRequired?.() ?? false;
		const isOptional = params.isOptional?.() ?? false;
		const defaultOptionality = formLayout().defaultOptionality;
		const showsOptionalMarker = isOptional && defaultOptionality !== 'optional';
		return {
			isRequired: !isOptional && (isRequired || defaultOptionality === 'required'),
			showsRequiredMarker: !showsOptionalMarker && isRequired && defaultOptionality !== 'required',
			showsOptionalMarker
		};
	};
}

export function useResolvedRequired(params: {
	isRequired?: () => boolean;
	isOptional?: () => boolean;
}): () => boolean {
	const optionality = useResolvedOptionality(params);
	return () => optionality().isRequired;
}

/** How a select trigger with search announces its required state. */
export interface SearchTriggerRequired {
	/** The trigger's `aria-required`. */
	readonly ariaRequired: 'true' | undefined;
	/** The trigger needs a hidden "Required" description. */
	readonly hasRequiredDescription: boolean;
}

/**
 * Resolve the required state of a Selector or MultiSelector trigger.
 *
 * With search, the editable trigger is a role-less button, where
 * `aria-required` is not allowed. The closed trigger then states the required
 * state in its name, through the Field label's visible marker, or else in a
 * hidden description. The search combobox carries `aria-required` while open.
 * Without search, or read-only, the trigger is the combobox and carries it.
 */
export function resolveSearchTriggerRequired({
	hasSearch,
	isReadOnly,
	isRequired,
	showsRequiredMarker,
	isInInputGroup,
	ariaLabel,
	ariaLabelledBy
}: {
	hasSearch: boolean;
	isReadOnly: boolean;
	isRequired: boolean;
	showsRequiredMarker: boolean;
	isInInputGroup: boolean;
	ariaLabel: string | undefined;
	ariaLabelledBy: string | undefined;
}): SearchTriggerRequired {
	const isSearchTrigger = hasSearch && !isReadOnly;
	const isLabelRequiredInName =
		showsRequiredMarker && !isInInputGroup && (ariaLabel == null || ariaLabelledBy != null);
	return {
		ariaRequired: isRequired && !isSearchTrigger ? 'true' : undefined,
		hasRequiredDescription: isSearchTrigger && isRequired && !isLabelRequiredInName
	};
}
