import type { SelectorOptionData } from './types.js';
import { isImeKeyEvent } from '../../utils/ime.js';
import { isShortcutChord } from '../../utils/typeahead-match.js';

/**
 * Ported from the second half of Astryx's `Selector/hooks.ts`.
 *
 * A pure keyboard/selection state machine, so the translation is mechanical:
 * `useState` → `$state`, and every `useCallback` dependency array → a read
 * through the options getter at call time. The returned handlers are plain
 * functions, which is what upstream's memoised identities amount to once there
 * is no reconciler to keep them stable for.
 *
 * **Type-to-select is not handled here.** It used to be, as a private matcher in
 * the `default:` branch; 0.4.x deleted it in favour of the shared
 * `useTypeahead`, which the caller composes *ahead* of `onKeyDown` (see
 * `selector.svelte`). That keeps matching consistent with the other collections
 * — menus, listboxes — and leaves consumers whose own input already filters the
 * items (`CommandPalette`) untouched. What is left in `default:` is the
 * `hasSearch` seeding path.
 *
 * `React.KeyboardEvent` becomes the native `KeyboardEvent`; the three properties
 * the switch reads (`key`, `ctrlKey`, `metaKey`) and `preventDefault()` are the
 * same on both.
 */

/**
 * Options for `useCombobox`. Module-private, as upstream declares it — its
 * `Selector/index.ts` publishes the two hook *functions* and neither type.
 */
interface UseComboboxOptions {
	/** The flattened, filtered list the keyboard model walks. */
	selectableItems: SelectorOptionData[];
	/** The currently selected value, if any. */
	value?: string;
	/** @default false */
	isDisabled?: boolean;
	/** Whether the popup is open. */
	isOpen: boolean;
	/**
	 * Whether a search input owns text entry. Turns off type-to-select and the
	 * Space-selects shortcut, both of which would eat characters.
	 * @default false
	 */
	hasSearch?: boolean;
	/** Open the popup. */
	onOpen: () => void;
	/** Close the popup. */
	onClose: () => void;
	/** Commit a selection. */
	onSelect?: (value: string) => void;
	/**
	 * Clear the current value. When provided, pressing Delete or Backspace on the
	 * closed trigger clears the selection — a keyboard equivalent of the clear
	 * button, so clearing is not mouse-only. No-op when the popup is open (arrow
	 * navigation owns those keys there) or when there is no value.
	 */
	onClear?: () => void;
	/**
	 * With `hasSearch`, printable characters typed on the trigger are appended to
	 * the search query (opening the popup if needed), so type-to-find works
	 * without a separate open step. Characters keep arriving here until focus
	 * lands in the search input, which then owns its own typing.
	 */
	onSearchSeed?: (char: string) => void;
	/** The listbox's id — item ids are derived from it. */
	listboxId: string;
}

/** Return value of `useCombobox`. Module-private, and named as upstream names it. */
interface UseComboboxResult {
	/** Index of the virtually focused option, or `-1`. */
	readonly highlightedIndex: number;
	/** Move the virtual cursor. */
	setHighlightedIndex: (index: number) => void;
	/** The DOM id of the option at `index` — the `aria-activedescendant` target. */
	getItemId: (index: number) => string;
	/** Click handler for the trigger. */
	onTriggerClick: () => void;
	/** Keydown handler for the trigger (and, filtered, for the search input). */
	onKeyDown: (e: KeyboardEvent) => void;
	/** Select an option, honouring its disabled state. */
	onItemSelect: (item: SelectorOptionData) => void;
	/** Move the highlight to a hovered option. */
	onItemMouseEnter: (item: SelectorOptionData, index: number) => void;
	/**
	 * Combobox semantics for a single-line field the caller renders itself.
	 * Upstream's `getFieldProps`, translated to Svelte's lowercase event
	 * attributes.
	 */
	getFieldProps: (handlers?: ComboboxFieldHandlers) => ComboboxFieldProps;
	/** Listbox semantics for the caller's list container. */
	getListboxProps: () => ComboboxListboxProps;
	/** Option semantics for the row at `index`. */
	getOptionProps: (index: number) => ComboboxOptionProps;
}

/** The caller's own handlers for its field, run after the hook's. */
interface ComboboxFieldHandlers {
	onKeyDown?: (event: KeyboardEvent) => void;
}

/** Spread onto the caller's field. */
interface ComboboxFieldProps {
	role: 'combobox';
	'aria-autocomplete': 'list';
	'aria-expanded': boolean;
	'aria-controls'?: string;
	'aria-activedescendant'?: string;
	onkeydown: (event: KeyboardEvent) => void;
}

/** Spread onto the caller's listbox, which the caller names. */
interface ComboboxListboxProps {
	id: string;
	role: 'listbox';
	onmousedown: (event: MouseEvent) => void;
}

/** Spread onto the caller's option at one index. */
interface ComboboxOptionProps {
	id: string;
	role: 'option';
	'aria-selected': boolean;
	'aria-disabled'?: true;
	onmousemove: () => void;
	onclick: () => void;
}

/**
 * Handles keyboard navigation and selection for combobox/listbox patterns.
 *
 * Type-to-select is not handled here: callers that want it compose the shared
 * `useTypeahead` hook and run it ahead of this handler (see `Selector`). That
 * keeps matching consistent with the other collections and leaves consumers
 * whose own input already filters the items (`CommandPalette`) untouched.
 */
export function useCombobox(options: () => UseComboboxOptions): UseComboboxResult {
	let highlightedIndex = $state(-1);

	function getItemId(index: number): string {
		return `${options().listboxId}-item-${index}`;
	}

	function getEnabledIndices(): number[] {
		return options()
			.selectableItems.map((item, i) => (!item.disabled ? i : -1))
			.filter((i) => i >= 0);
	}

	function findSelectedIndex(): number {
		const { selectableItems, value } = options();
		return selectableItems.findIndex((item) => item.value === value);
	}

	function closeAndReset(): void {
		highlightedIndex = -1;
		options().onClose();
	}

	function selectItem(item: SelectorOptionData): void {
		if (item.disabled) {
			return;
		}
		options().onSelect?.(item.value);
		closeAndReset();
	}

	function onTriggerClick(): void {
		const o = options();
		if (o.isDisabled ?? false) {
			return;
		}
		if (o.isOpen) {
			closeAndReset();
		} else {
			o.onOpen();
			if (!(o.hasSearch ?? false)) {
				const selectedIndex = findSelectedIndex();
				highlightedIndex = selectedIndex >= 0 ? selectedIndex : 0;
			}
		}
	}

	function onItemMouseEnter(item: SelectorOptionData, index: number): void {
		if (!item.disabled) {
			highlightedIndex = index;
		}
	}

	function onKeyDown(e: KeyboardEvent): void {
		const o = options();
		const hasSearch = o.hasSearch ?? false;
		const isOpen = o.isOpen;
		const selectableItems = o.selectableItems;

		if (o.isDisabled ?? false) {
			return;
		}

		const enabledIndices = getEnabledIndices();

		switch (e.key) {
			case 'ArrowDown':
				e.preventDefault();
				if (!isOpen) {
					o.onOpen();
					highlightedIndex = 0;
				} else {
					const currentEnabledPos = enabledIndices.indexOf(highlightedIndex);
					const nextPos = Math.min(currentEnabledPos + 1, enabledIndices.length - 1);
					highlightedIndex = enabledIndices[nextPos] ?? highlightedIndex;
				}
				break;

			case 'ArrowUp':
				e.preventDefault();
				if (!isOpen) {
					o.onOpen();
					highlightedIndex = selectableItems.length - 1;
				} else {
					const currentEnabledPos = enabledIndices.indexOf(highlightedIndex);
					const prevPos = Math.max(currentEnabledPos - 1, 0);
					highlightedIndex = enabledIndices[prevPos] ?? highlightedIndex;
				}
				break;

			case ' ':
				if (hasSearch) {
					break;
				}
			// A space mid-typeahead extends the query instead of activating; the
			// caller's `useTypeahead` claims it before this handler ever runs.
			// falls through
			case 'Enter':
				e.preventDefault();
				if (isOpen && highlightedIndex >= 0) {
					const item = selectableItems[highlightedIndex];
					if (item && !item.disabled) {
						selectItem(item);
					}
				} else if (!isOpen) {
					o.onOpen();
					if (!hasSearch) {
						const selectedIndex = findSelectedIndex();
						highlightedIndex = selectedIndex >= 0 ? selectedIndex : 0;
					}
				}
				break;

			case 'Escape':
				if (isOpen) {
					e.preventDefault();
					closeAndReset();
				}
				break;

			case 'Tab':
				if (isOpen) {
					closeAndReset();
				}
				break;

			case 'Home':
				e.preventDefault();
				if (isOpen && enabledIndices.length > 0) {
					highlightedIndex = enabledIndices[0];
				}
				break;

			case 'End':
				e.preventDefault();
				if (isOpen && enabledIndices.length > 0) {
					highlightedIndex = enabledIndices[enabledIndices.length - 1];
				}
				break;

			// PageUp/PageDown mirror Home/End. In search mode Home/End stay on the
			// input for caret movement (APG editable combobox), so these are the
			// sanctioned substitute for jumping to the first/last option.
			case 'PageUp':
				e.preventDefault();
				if (isOpen && enabledIndices.length > 0) {
					highlightedIndex = enabledIndices[0];
				}
				break;

			case 'PageDown':
				e.preventDefault();
				if (isOpen && enabledIndices.length > 0) {
					highlightedIndex = enabledIndices[enabledIndices.length - 1];
				}
				break;

			case 'Delete':
			case 'Backspace':
				// Keyboard equivalent of the clear button (comboboxes-2): clear the
				// value from the closed trigger so clearing is not mouse-only. When
				// hasSearch is active these keys must edit the search text instead,
				// and when the popup is open arrow navigation owns interaction, so
				// only handle the closed non-search case with a clearable value.
				if (!hasSearch && !isOpen && o.onClear != null && o.value != null) {
					e.preventDefault();
					o.onClear();
				}
				break;

			default:
				// Keys land here only while the trigger holds focus — once the search
				// input takes over it handles its own typing — so they belong in the
				// query, including the ones racing the open.
				if (hasSearch && o.onSearchSeed && e.key.length === 1 && !isShortcutChord(e)) {
					if (!isOpen) {
						o.onOpen();
					}
					o.onSearchSeed(e.key);
				}
				break;
		}
	}

	function getFieldProps(handlers: ComboboxFieldHandlers = {}): ComboboxFieldProps {
		const listboxId = options().listboxId;
		const isListboxShown = options().isOpen && options().selectableItems.length > 0;
		const activeDescendant =
			isListboxShown && highlightedIndex >= 0 && highlightedIndex < options().selectableItems.length
				? getItemId(highlightedIndex)
				: undefined;

		return {
			role: 'combobox',
			'aria-autocomplete': 'list',
			'aria-expanded': isListboxShown,
			'aria-controls': isListboxShown ? listboxId : undefined,
			'aria-activedescendant': activeDescendant,
			onkeydown: (event: KeyboardEvent) => {
				onFieldKeyDown(event);
				if (!event.defaultPrevented) {
					handlers.onKeyDown?.(event);
				}
			}
		};
	}

	/**
	 * Upstream's field model (AST-075), distinct from `onKeyDown`'s trigger
	 * model: a single-line field keeps every key the list does not need.
	 *
	 * - A chord is the field's own command, except Escape;
	 * - an IME composition owns every key, Escape included;
	 * - ArrowDown on a closed field shows the hidden list;
	 * - with the list shown only the arrows (wrapping), Enter and Escape are
	 *   claimed. Home/End stay with the caret until their behaviour is decided
	 *   (AST-075 OQ2).
	 */
	function onFieldKeyDown(e: KeyboardEvent): void {
		const o = options();
		if ((o.isDisabled ?? false) || isImeKeyEvent(e)) {
			return;
		}
		if ((e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) && e.key !== 'Escape') {
			return;
		}
		const enabledIndices = getEnabledIndices();
		if (!o.isOpen) {
			// A single-line field has no caret work for ArrowDown, so it shows the
			// hidden list.
			if (e.key === 'ArrowDown' && o.selectableItems.length > 0) {
				o.onOpen();
				e.preventDefault();
				highlightedIndex = enabledIndices[0] ?? -1;
			}
			return;
		}
		switch (e.key) {
			case 'ArrowDown':
			case 'ArrowUp': {
				// The list keeps the arrows even with nothing to move to, so they
				// never move the caret under an open list.
				e.preventDefault();
				if (enabledIndices.length === 0) {
					break;
				}
				// Wraps at either end, as the typeahead input does; with nothing
				// active, ArrowDown starts at the first option and ArrowUp at the
				// last.
				const count = enabledIndices.length;
				const position = enabledIndices.indexOf(highlightedIndex);
				const next =
					e.key === 'ArrowDown'
						? (position + 1) % count
						: position < 0
							? count - 1
							: (position - 1 + count) % count;
				highlightedIndex = enabledIndices[next];
				break;
			}
			case 'Enter': {
				// Only a pick stops the field's own Enter (a send, a newline).
				const item = highlightedIndex >= 0 ? o.selectableItems[highlightedIndex] : null;
				if (item != null && !item.disabled) {
					e.preventDefault();
					selectItem(item);
				}
				break;
			}
			case 'Escape':
				// Claimed, so an enclosing layer stays open on this press.
				e.preventDefault();
				closeAndReset();
				break;
			default:
				// Every other key reaches the field unchanged.
				break;
		}
	}

	function getListboxProps(): ComboboxListboxProps {
		return {
			id: options().listboxId,
			role: 'listbox',
			// A press anywhere in the list keeps focus in the field.
			onmousedown: (event: MouseEvent) => event.preventDefault()
		};
	}

	function getOptionProps(index: number): ComboboxOptionProps {
		const item = options().selectableItems[index];
		const isOptionDisabled = item?.disabled === true;
		return {
			id: getItemId(index),
			role: 'option',
			'aria-selected': index === highlightedIndex,
			...(isOptionDisabled ? { 'aria-disabled': true as const } : {}),
			onmousemove: () => {
				if (item != null && !isOptionDisabled) {
					onItemMouseEnter(item, index);
				}
			},
			onclick: () => {
				if (item != null) {
					selectItem(item);
				}
			}
		};
	}

	return {
		get highlightedIndex() {
			return highlightedIndex;
		},
		setHighlightedIndex: (index: number) => {
			highlightedIndex = index;
		},
		getItemId,
		onTriggerClick,
		onKeyDown,
		onItemSelect: selectItem,
		onItemMouseEnter,
		getFieldProps,
		getListboxProps,
		getOptionProps
	};
}
