<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { BaseProps } from '../../base-props.js';
	import type { SizeValue } from '../../internal/types.js';
	import type { InputStatus, InputStatusType } from '../field/types.js';
	import type { FieldStatusVariant } from '../field-status/field-status.stylex.js';
	import type { IconName } from '../icon/icon-registry.js';
	// `TypeaheadSize` is published from `typeahead.stylex.ts`, derived from the
	// wrapper size style keys — the arrangement `TextInput`/`Selector` use.
	import type { TypeaheadSize } from './typeahead.stylex.js';
	import type { SearchableItem, SearchSource } from './types.js';
	import type { BaseTypeaheadHandle, BaseTypeaheadMenu } from './base-typeahead.svelte';

	// `TypeaheadSize` is not re-exported from here — the barrel publishes it
	// straight from `typeahead.stylex.ts`, the arrangement `NumberInputSize` uses.

	// `TypeaheadStatus`/`TypeaheadStatusType` alias Field's `InputStatus`/
	// `InputStatusType`, as upstream re-exports them from `Typeahead.tsx`.
	export type TypeaheadStatus = InputStatus;
	export type TypeaheadStatusType = InputStatusType;

	/**
	 * `onchange` is omitted so the component's own `onChange` is not shadowed by
	 * the native handler arriving through the rest spread — the hole `NumberInput`
	 * and `Selector` close for the same reason.
	 */
	export interface TypeaheadProps<T extends SearchableItem> extends Omit<
		BaseProps<HTMLDivElement>,
		'onchange'
	> {
		/** Accessible label (required). */
		label: string;
		/**
		 * Visually hide the label.
		 * @default false
		 */
		isLabelHidden?: boolean;
		/** Helper text. */
		description?: string;
		/**
		 * Required field.
		 * @default false
		 */
		isRequired?: boolean;
		/**
		 * Optional field.
		 * @default false
		 */
		isOptional?: boolean;
		/** Validation status. */
		status?: InputStatus;
		/**
		 * How the status message is placed relative to the input.
		 * - `attached`: message overlaps directly below the input (bordered treatment)
		 * - `detached`: message floats below as a separate element with spacing
		 * @default 'attached'
		 */
		statusVariant?: FieldStatusVariant;
		/**
		 * Icon to display at the start of the input — a registry name, or a snippet
		 * for a custom icon. Upstream applies `size="sm" color="secondary"` to a
		 * registry icon; a snippet is authored by the caller, so set them yourself
		 * to match.
		 */
		startIcon?: IconName | Snippet;
		/**
		 * Width of the field. Numbers are treated as pixels, strings are used as-is
		 * (e.g. `'100%'`). Sizes the whole field (label, control, and status) so they
		 * stay aligned, unlike setting width via `xstyle`/`class`/`style`.
		 */
		width?: SizeValue;
		/** Label tooltip. */
		labelTooltip?: string;
		/** Search source providing items. */
		searchSource: SearchSource<T>;
		/** Currently selected item (null = nothing selected). */
		value: T | null;
		/** Callback when selection changes. */
		onChange: (item: T | null) => void;
		/** Renderer for dropdown items. Default: `TypeaheadItem`. */
		renderItem?: Snippet<[T]>;
		/** Placeholder text. */
		placeholder?: string;
		/**
		 * Show results on focus before typing.
		 * @default false
		 */
		hasEntriesOnFocus?: boolean;
		/**
		 * Max dropdown items.
		 * @default 10
		 */
		maxMenuItems?: number;
		/**
		 * Minimum query length before the search source is queried. Below it no
		 * search runs and the menu stays closed.
		 * @default 1
		 */
		minQueryLength?: number;
		/**
		 * Text shown when no results found.
		 * @default 'No results found'
		 */
		emptySearchResultsText?: string;
		/**
		 * Whether the input is disabled.
		 * @default false
		 */
		isDisabled?: boolean;
		/**
		 * Explains why the input is disabled. When set together with `isDisabled`,
		 * the input shows a tooltip with this text on hover and keyboard focus, and
		 * the field stays focusable (via `aria-disabled`) so the reason is
		 * discoverable by keyboard and assistive technology. Editing and selection
		 * stay blocked.
		 *
		 * Use this instead of wrapping a disabled input in `Tooltip` — disabled
		 * controls don't emit the pointer events an external tooltip needs.
		 */
		disabledMessage?: string;
		/**
		 * Show clear button.
		 * @default true
		 */
		hasClear?: boolean;
		/**
		 * Auto-focus on mount.
		 * @default false
		 */
		hasAutoFocus?: boolean;
		/**
		 * Input size.
		 * @default 'md'
		 */
		size?: TypeaheadSize;
		/**
		 * Debounce delay in ms before triggering search after typing.
		 * Set to 0 for synchronous/local search sources that don't need debouncing.
		 * @default 150
		 */
		debounceMs?: number;
		/** Query change callback. */
		onChangeQuery?: (query: string) => void;
		/** Callback when the dropdown opens or closes. */
		onOpenChange?: (isOpen: boolean) => void;
		/**
		 * What the menu shows: the result list, optionally with information around
		 * it, or content that takes focus. Forwarded to `BaseTypeahead`; see
		 * {@link BaseTypeaheadMenu}.
		 */
		menu?: BaseTypeaheadMenu;
		/**
		 * Key handler. Runs after the built-in key handling, so it observes every
		 * key and cannot cancel navigation, selection, or token editing. It
		 * receives keys on the combobox input and on the field's other controls
		 * (the clear button and tokens).
		 */
		onKeyDown?: (event: KeyboardEvent) => void;
	}
</script>

<script lang="ts" generics="T extends SearchableItem">
	import { useSize } from '../../internal/contexts.svelte.js';
	import { cx, mergeStyle } from '../../internal/sx.js';
	import { stableClassName } from '../../internal/naming.js';
	import { themeProps } from '../../internal/theme-props.js';
	import { isImeKeyEvent } from '../../utils/ime.js';
	import { getInputARIA } from '../../utils/input-aria.js';
	import { useAnnounce } from '../../hooks/use-announce.js';
	import { useInputStatusIcon } from '../../hooks/use-input-status-icon.svelte.js';
	import { isStatusButtonPress } from '../../hooks/status-button-press.js';
	import { useTranslator } from '../../i18n/use-translator.svelte.js';
	import Field from '../field/field.svelte';
	import Icon from '../icon/icon.svelte';
	import InputClearButton from '../field/input-clear-button.svelte';
	import Token from '../token/token.svelte';
	import TooltipLayer from '../tooltip/tooltip-layer.svelte';
	import { useTooltip } from '../tooltip/use-tooltip.svelte.js';
	import VisuallyHidden from '../visually-hidden/visually-hidden.svelte';
	import { useInputGroup } from '../input-group/input-group-context.svelte.js';
	import { inputGroupItemProps } from '../input-group/group-styles.stylex.js';
	import { useFormLayout } from '../form-layout/form-layout-context.svelte.js';
	import BaseTypeahead from './base-typeahead.svelte';
	import TypeaheadEndLane from './typeahead-end-lane.svelte';
	import {
		createBusyIndicatorLane,
		setBusyIndicatorLaneContext
	} from './busy-indicator-lane.svelte.js';
	import { setTrailingKeyDownContext } from './trailing-key-down.svelte.js';
	import {
		typeaheadContentLaneAttrs,
		typeaheadInputHiddenStyle,
		typeaheadTokenOverlayStyle,
		typeaheadWrapperAttrs
	} from './typeahead.stylex.js';

	type AriaBooleanish = boolean | 'true' | 'false';

	/**
	 * A search-as-you-type component for selecting an item from a search source.
	 *
	 * Wraps `BaseTypeahead` with `Field` for label, description, and status. Owns
	 * the input wrapper styling, the selected-value token, and edit mode.
	 *
	 * Edit mode: clicking the token or input area removes the token, populates the
	 * input with the value's label, and selects all text. Blurring without
	 * selecting restores the original token. Escape also restores.
	 *
	 * @example
	 * ```svelte
	 * <Typeahead
	 *   label="Assignee"
	 *   searchSource={userSource}
	 *   value={assignee}
	 *   onChange={(item) => (assignee = item)}
	 *   placeholder="Search users..."
	 * />
	 * ```
	 */
	const {
		label,
		isLabelHidden = false,
		description,
		isRequired = false,
		isOptional = false,
		status,
		statusVariant = 'attached',
		startIcon,
		labelTooltip,
		searchSource,
		value,
		onChange,
		renderItem,
		placeholder,
		hasEntriesOnFocus,
		maxMenuItems,
		minQueryLength,
		emptySearchResultsText,
		isDisabled = false,
		disabledMessage,
		hasClear = true,
		hasAutoFocus,
		size: sizeProp,
		debounceMs,
		onChangeQuery,
		onOpenChange,
		menu,
		onKeyDown,
		width,
		xstyle,
		class: className,
		style: styleProp,
		'aria-describedby': ariaDescribedByProp,
		'aria-invalid': ariaInvalidProp,
		'aria-labelledby': ariaLabelledByProp,
		'aria-required': ariaRequiredProp,
		'data-testid': testId
	}: TypeaheadProps<T> = $props();

	const t = useTranslator();
	const resolveSize = useSize();
	const size = $derived(resolveSize(sizeProp, 'md'));
	const announce = useAnnounce();

	// A form-level `defaultOptionality` means "only the exception is marked":
	// a field is required unless it opts out with `isOptional`. The visible
	// marker hides it, so assistive technology must still hear it as required.
	const formLayout = useFormLayout();
	const isEffectivelyRequired = $derived(
		isRequired || (!isOptional && formLayout().defaultOptionality === 'required')
	);

	function joinAriaIDs(...values: (string | null | undefined | false)[]): string | undefined {
		const ids = values
			.flatMap((value) => (typeof value === 'string' ? value.trim().split(/\s+/) : []))
			.filter(Boolean);
		return ids.length === 0 ? undefined : Array.from(new Set(ids)).join(' ');
	}

	// One base id with derived suffixes — the counterpart to upstream's four
	// `useId` calls, plus a fifth for the tooltip, which our `useTooltip` takes as
	// an input where upstream's mints it internally.
	const uid = $props.id();
	const inputId = `${uid}-input`;
	const inputLabelId = `${uid}-input-label`;
	const descriptionId = `${uid}-description`;
	const statusMessageId = `${uid}-status`;
	const tooltipId = `${uid}-tooltip`;
	const statusTooltipId = `${uid}-status-tip`;

	const inputGroup = useInputGroup();

	// The field's busy state lives in a lane, not this component's state: the
	// base owns when a search starts and settles, and this field only paints
	// the indicator in its end lane. The lane is provided by context so no
	// handoff prop joins `BaseTypeaheadProps`' exported surface; see
	// busy-indicator-lane.svelte.ts.
	const busyLane = createBusyIndicatorLane();
	setBusyIndicatorLaneContext(() => busyLane);

	// The consumer key handler reaches keys on the combobox input through
	// trailing context, after the base's own handling, and keys on the field's
	// other controls through the wrapper's key handler below.
	setTrailingKeyDownContext(() => onKeyDown);

	let wrapperEl = $state<HTMLDivElement | null>(null);
	let inputEl = $state<HTMLInputElement | null>(null);
	let baseTypeahead = $state<BaseTypeaheadHandle | null>(null);

	/**
	 * Upstream forwards `handleRef` to `BaseTypeahead`, whose handle opens and
	 * closes the menu. In this port the handle is the instance itself, so these
	 * are exports reached with `bind:this` — see `BaseTypeaheadHandle`.
	 */
	export function open(): void {
		baseTypeahead?.open();
	}

	/** Closes the menu; see `open()`. */
	export function close(): void {
		baseTypeahead?.close();
	}

	// Disabled-reason tooltip. Disabled controls swallow pointer events, so the
	// tooltip listeners attach to the input wrapper (which already exists) and the
	// input stays perceivable via aria-disabled + readonly instead of the disabled
	// attribute. Editing and selection stay blocked by the isDisabled guards.
	const showsDisabledMessage = $derived(isDisabled && !!disabledMessage);
	const disabledMessageTooltip = useTooltip(() => ({
		id: tooltipId,
		placement: 'above' as const,
		// The wrapper div is not naturally focusable; focusin bubbles up from the
		// input, so always attach focus listeners.
		focusTrigger: 'always' as const,
		isEnabled: showsDisabledMessage
	}));

	// Edit mode: when the user clicks the token to edit the selected value
	let isEditing = $state(false);
	let editingValue = $state.raw<T | null>(null);
	// Whether the base's list is shown. Escape hides the list first; only a
	// second Escape leaves edit mode and restores the token.
	let isListOpen = false;

	// Show token when value is selected and not in edit mode
	const showToken = $derived(value != null && !isEditing);

	/** Set the input's value and tell the base, which owns the query state. */
	function setInputValue(input: HTMLInputElement, next: string): void {
		const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
		setter?.call(input, next);
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}

	/**
	 * Focus the token's button once it renders. Used after edit mode ends, so
	 * keyboard users stay in the component instead of falling to the page body.
	 */
	function focusTokenNextFrame(): void {
		requestAnimationFrame(() => {
			// `Token` exposes no element seam (it neither spreads rest nor takes an
			// attachment — see port/todo.md), so the token is found by the stable
			// `astryx-token` class `themeProps` stamps on it, scoped to this
			// component's own wrapper. Upstream holds a `tokenRef`.
			const tokenEl = wrapperEl?.querySelector<HTMLElement>(`.${stableClassName('token')}`);
			if (tokenEl) {
				const button = tokenEl.querySelector('button');
				(button ?? tokenEl).focus();
			}
		});
	}

	/**
	 * Enter edit mode: remove the token visually, populate the input with the
	 * value label and select it.
	 *
	 * Everything happens inside the tap or click that asked for it, never a
	 * frame later: iOS raises the software keyboard only for a focus made while
	 * the browser is still dispatching the person's own tap. Deferred to an
	 * animation frame, the focus landed with no keyboard.
	 */
	function handleEnterEditMode(): void {
		if (isDisabled || !value) {
			return;
		}
		const current = value;
		editingValue = current;
		isEditing = true;
		// The base will receive onChangeQuery with the value's label
		onChangeQuery?.(current.label);
		const input = inputEl;
		if (input) {
			// The base manages its own query state, so set the input value and
			// sync it before focusing: its focus handler must see the label, not
			// an empty query (which would open the hasEntriesOnFocus bootstrap).
			setInputValue(input, current.label);
			input.focus();
			input.setSelectionRange(0, input.value.length);
		}
	}

	/** Restore the token if editing and no selection was made. */
	function handleBlur(e: FocusEvent): void {
		// Don't restore if focus is moving within the wrapper (e.g. to dropdown)
		if (wrapperEl?.contains(e.relatedTarget as Node | null)) {
			return;
		}

		if (editingValue && isEditing) {
			isEditing = false;
			editingValue = null;
			// Value was never cleared from parent, so no onChange needed
		}
	}

	/** Handle selection from the dropdown — clears edit mode. */
	function handleChange(item: T | null): void {
		isEditing = false;
		editingValue = null;
		onChange(item);
		// After selection, focus the token so keyboard users stay in the component.
		if (item) {
			focusTokenNextFrame();
		}
	}

	/**
	 * Handle clear (explicit X button on the token). Edit mode copied the label
	 * into the base's query, and the base only resets that query on a selection,
	 * so clearing has to empty it the way entering edit mode filled it (#7038).
	 */
	function handleClear(): void {
		const input = inputEl;
		if (input && input.value !== '') {
			setInputValue(input, '');
		}
		isEditing = false;
		editingValue = null;
		onChange(null);
		input?.focus();
	}

	/** Backspace or Delete on the selected token clears it, or starts editing. */
	function handleTokenKeyDown(e: KeyboardEvent): boolean {
		if (e.key !== 'Backspace' && e.key !== 'Delete') {
			return false;
		}
		if (isDisabled || !value) {
			return false;
		}
		const target = e.target as Element | null;
		if (target?.closest(`.${stableClassName('token')}`) == null) {
			return false;
		}
		e.preventDefault();
		if (hasClear) {
			const label = value.label;
			handleClear();
			announce(t('@astryx.typeahead.selectionCleared', { label }));
		} else {
			handleEnterEditMode();
		}
		return true;
	}

	/** Escape during edit mode restores the token, after the list is hidden. */
	function handleKeyDown(e: KeyboardEvent): void {
		// BaseTypeahead invokes this external handler *before* its own IME guard,
		// so we must guard here too: an IME candidate window uses Escape to cancel
		// the pending composition, and that composing Escape fires before
		// compositionend. Without this, a Korean/Japanese/Chinese user cancelling a
		// candidate would instead exit edit mode and blur the field.
		// See utils/ime.ts.
		if (isImeKeyEvent(e)) {
			return;
		}
		if (e.key === 'Escape' && editingValue && !isListOpen) {
			e.preventDefault();
			isEditing = false;
			editingValue = null;
			focusTokenNextFrame();
		}
	}

	/** Track the base's open state without taking the caller's callback over. */
	function handleOpenChange(isOpen: boolean): void {
		isListOpen = isOpen;
		onOpenChange?.(isOpen);
	}

	const statusIcon = useInputStatusIcon(() => ({
		id: statusTooltipId,
		status,
		statusVariant,
		isInGroup: !!inputGroup
	}));

	/** Click the wrapper to focus the input or enter edit mode. A click on the status info-tip leaves focus on it, so its tip can open. */
	function handleWrapperClick(event: MouseEvent): void {
		if (isDisabled || isStatusButtonPress(event.target, statusIcon.describedBy)) {
			return;
		}
		if (showToken) {
			handleEnterEditMode();
		} else {
			inputEl?.focus();
		}
	}

	/** Keys on the field's other controls: the token's clear/edit keys, then the caller's handler. */
	function handleWrapperKeyDown(event: KeyboardEvent): void {
		if (event.target === inputEl) {
			return;
		}
		if (handleTokenKeyDown(event)) {
			return;
		}
		onKeyDown?.(event);
	}

	const groupValue = $derived(inputGroup ? inputGroup() : null);
	const aria = $derived.by(() => {
		const base = getInputARIA(
			inputLabelId,
			[
				description ? descriptionId : null,
				!inputGroup && statusVariant !== 'tooltip' && status?.message ? statusMessageId : null,
				statusIcon.describedBy,
				showsDisabledMessage ? disabledMessageTooltip.describedBy : null
			],
			groupValue ? { labelID: groupValue.labelID, describedByIDs: groupValue.describedByIDs } : null
		);
		// A caller aria-labelledby names the input together with the field's own
		// label (the field label standalone, the group and input labels in a
		// group), as upstream joins them.
		return {
			ariaLabelledBy:
				ariaLabelledByProp != null
					? joinAriaIDs(base.ariaLabelledBy ?? inputLabelId, ariaLabelledByProp)
					: base.ariaLabelledBy,
			ariaDescribedBy: joinAriaIDs(base.ariaDescribedBy, ariaDescribedByProp)
		};
	});
	const ariaRequired = $derived<AriaBooleanish | undefined>(
		isEffectivelyRequired
			? 'true'
			: ((ariaRequiredProp as AriaBooleanish | null | undefined) ?? undefined)
	);
	const ariaInvalid = $derived<AriaBooleanish | 'grammar' | 'spelling' | undefined>(
		status?.type === 'error'
			? 'true'
			: ((ariaInvalidProp as AriaBooleanish | 'grammar' | 'spelling' | null | undefined) ??
					undefined)
	);

	// Captures the `<input>` `BaseTypeahead` renders — the counterpart to
	// upstream's `ref={inputRef}`, travelling through the rest props the base
	// spreads onto it.
	const captureInput = (el: Element): void => {
		inputEl = el as HTMLInputElement;
	};

	const theme = $derived(themeProps('typeahead', { size, status: status?.type }));
	const wrapperAttrs = $derived(
		typeaheadWrapperAttrs(size, status?.type, isDisabled, inputGroup != null, xstyle)
	);
	const contentLaneAttrs = typeaheadContentLaneAttrs();
</script>

{#snippet startIconSlot()}
	{#if typeof startIcon === 'string'}
		<Icon icon={startIcon} size="sm" color="secondary" />
	{:else if startIcon}
		{@render startIcon()}
	{/if}
{/snippet}

{#snippet clearButton()}
	<InputClearButton
		label={t('@astryx.typeahead.clearSelection')}
		onclick={(e) => {
			e.stopPropagation();
			handleClear();
		}}
	/>
{/snippet}

{#snippet typeaheadContent()}
	<!--
		The wrapper is the click target and the dropdown anchor. It is not focusable
		and carries no role: the `role="combobox"` input inside it is the control,
		and the click handler exists only to widen the hit area over the padding and
		the token — both of which sit inside the same field the input already
		exposes to keyboard users.

		Keys on the field's other controls (the clear button, tokens) reach a
		consumer `onKeyDown` here; keys on the input reach it through trailing
		context after the base's built-in handling.
	-->
	<div
		bind:this={wrapperEl}
		{@attach disabledMessageTooltip.attachTrigger}
		data-testid={testId}
		onclick={handleWrapperClick}
		onfocusout={handleBlur}
		onkeydown={handleWrapperKeyDown}
		{...inputGroup ? inputGroupItemProps : {}}
		{...theme}
		class={cx(theme.class, wrapperAttrs.class, inputGroup ? className : undefined)}
		style={mergeStyle(
			wrapperAttrs.style,
			inputGroup ? (styleProp as string | undefined) : undefined
		)}
	>
		{#if startIcon}{@render startIconSlot()}{/if}
		{#if inputGroup}
			<VisuallyHidden id={inputLabelId}>{label}</VisuallyHidden>
		{/if}
		<!--
			The field's content lane: the input, and the token painted over it.
			This is the box the value is allowed to occupy, and it is what keeps
			the end lane's space its own — the lane is an ordinary flex item that
			ends exactly where the end lane begins, so a value bounded by it can
			never reach the clear button or the spinner.
		-->
		<div class={contentLaneAttrs.class} style={contentLaneAttrs.style}>
			{#if showToken && value}
				<Token
					label={value.label}
					{size}
					onclick={handleEnterEditMode}
					{isDisabled}
					xstyle={typeaheadTokenOverlayStyle}
				/>
			{/if}
			<BaseTypeahead
				bind:this={baseTypeahead}
				{@attach captureInput}
				{searchSource}
				{value}
				onChange={handleChange}
				{renderItem}
				placeholder={showToken ? undefined : placeholder}
				{hasEntriesOnFocus}
				{maxMenuItems}
				{minQueryLength}
				{emptySearchResultsText}
				{isDisabled}
				{hasAutoFocus}
				isFocusableDisabled={isDisabled}
				{inputId}
				ariaDescribedBy={aria.ariaDescribedBy}
				ariaLabelledBy={aria.ariaLabelledBy}
				aria-required={ariaRequired}
				aria-invalid={ariaInvalid}
				{onChangeQuery}
				onOpenChange={handleOpenChange}
				{menu}
				{debounceMs}
				anchorEl={wrapperEl}
				onKeyDown={handleKeyDown}
				inputXStyle={showToken ? typeaheadInputHiddenStyle : undefined}
				inputTabIndex={showToken ? -1 : undefined}
				{size}
			/>
		</div>
		<TypeaheadEndLane
			lane={busyLane}
			loadingLabel={t('@astryx.typeahead.loading')}
			clear={hasClear && value && !isDisabled ? clearButton : undefined}
			{statusIcon}
		/>
	</div>
	{#if showsDisabledMessage && disabledMessage}
		<TooltipLayer tooltip={disabledMessageTooltip}>{disabledMessage}</TooltipLayer>
	{/if}
{/snippet}

{#if inputGroup}
	{@render typeaheadContent()}
{:else}
	<Field
		{label}
		{isLabelHidden}
		{description}
		inputID={inputId}
		labelID={inputLabelId}
		descriptionID={description ? descriptionId : undefined}
		{isOptional}
		{isRequired}
		{isDisabled}
		status={status
			? {
					type: status.type,
					message: status.message,
					messageID: status.message ? statusMessageId : undefined
				}
			: undefined}
		{statusVariant}
		{labelTooltip}
		{width}
		{xstyle}
		class={className}
		style={styleProp}
	>
		{@render typeaheadContent()}
	</Field>
{/if}
