import type { Component, Snippet } from 'svelte';
import {
	getInteractionModality,
	trackInteractionModality
} from '../../utils/interaction-modality.js';
import { isElement, isHTMLElement } from '../../utils/node-type.js';

/**
 * Ported from Astryx's `Text/TruncationTooltip.tsx` (`useCutTextOnKeyboardFocus`).
 *
 * Internal: the package does not export it (`cutTextOnKeyboardFocus.exports.test.ts`).
 */

export interface UndescribedTooltipShape {
	anchor: HTMLElement | null;
	content: string | number | Snippet;
	onHide: () => void;
}

export type UndescribedTooltipComponent = Component<UndescribedTooltipShape>;

let cachedTooltip: UndescribedTooltipComponent | null = null;
let loadingTooltip: Promise<UndescribedTooltipComponent | null> | null = null;

function loadUndescribedTooltip(): Promise<UndescribedTooltipComponent | null> {
	if (cachedTooltip != null) {
		return Promise.resolve(cachedTooltip);
	}
	if (loadingTooltip == null) {
		loadingTooltip = import('../tooltip/undescribed-tooltip.svelte')
			.then((mod) => {
				cachedTooltip = mod.default as UndescribedTooltipComponent;
				return cachedTooltip;
			})
			.catch(() => null);
	}
	return loadingTooltip;
}

/** Whether a box clips its content. */
function overflows(element: Element): boolean {
	const box = element.clientWidth || (isHTMLElement(element) ? element.offsetWidth : 0);
	return box > 0 && element.scrollWidth > box;
}

/** Whether an element is visually hidden: a screen-reader-only label. */
function isVisuallyHidden(element: Element): boolean {
	const style = element.ownerDocument.defaultView?.getComputedStyle(element);
	return (
		style != null &&
		style.position === 'absolute' &&
		((style.clip !== '' && style.clip !== 'auto') ||
			(style.clipPath !== '' && style.clipPath !== 'none'))
	);
}

// A field and its value: an input, or a widget that shows a chosen value (a
// Selector's combobox). Its value is not the component's text.
const FIELD_SELECTOR =
	'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="combobox"], [role="listbox"], [role="searchbox"], [role="spinbutton"], [role="slider"], [role="textbox"]';

/**
 * Whether an element is left out of the measured text: hidden, a hidden copy
 * (ToggleButton's bold-width reservation), visually hidden, or a field, whose
 * value clips inside its own box and is not the cut text.
 */
function isLeftOut(element: Element): boolean {
	return (
		element.closest(`[hidden], [aria-hidden="true"], ${FIELD_SELECTOR}`) != null ||
		isVisuallyHidden(element)
	);
}

/** Whether text is cut: its box, or a box inside it that a reader sees, clips it. */
function isTextCut(element: HTMLElement): boolean {
	return (
		overflows(element) ||
		[...element.querySelectorAll('*')].some((child) => !isLeftOut(child) && overflows(child))
	);
}

/**
 * The text a sighted reader sees, without hidden, visually hidden and field
 * text: the label or heading itself.
 */
function visibleText(root: HTMLElement): string {
	let text = '';
	const walk = (node: Node): void => {
		if (node.nodeType === 3) {
			text += node.textContent ?? '';
		} else if (isElement(node) && !isLeftOut(node)) {
			node.childNodes.forEach(walk);
		}
	};
	walk(root);
	return text.replace(/\s+/g, ' ').trim();
}

export interface UseCutTextOnKeyboardFocusOptions {
	/** The element focus reaches and the tooltip attaches to. */
	readonly anchor: HTMLElement | null;
	/** The element whose text is cut; the anchor itself when omitted. */
	readonly measure?: HTMLElement | null;
	readonly isEnabled: boolean;
	/** Returns true when another tooltip already describes the anchor. */
	readonly isSuppressed?: (anchor: HTMLElement) => boolean;
}

export interface CutTextOnKeyboardFocus {
	/** The full text while keyboard focus is inside and the text is cut. */
	readonly cutText: string | null;
	/**
	 * The tooltip that shows `cutText` with no description, once its module
	 * has loaded (after the first render, as tooltip code loads).
	 */
	readonly Tooltip: UndescribedTooltipComponent | null;
	/** Closes the tooltip; pass it as the tooltip's `onHide` (Escape). */
	readonly hide: () => void;
	readonly onfocus: (event: FocusEvent) => void;
	readonly onblur: (event: FocusEvent) => void;
	/** A press closes it, as a press closes a tooltip. */
	readonly onpointerdown: () => void;
}

/**
 * Shows a component's cut text in an undescribed tooltip on keyboard focus:
 * a Button's cut label, a table header cell's cut heading. When keyboard focus
 * reaches the anchor (or an element inside it), it measures `measure`'s
 * text; if the text is cut, `cutText` holds it until focus leaves the anchor,
 * Escape, or a press. A hover, a pointer-focused field and a touch tap show
 * nothing, and nothing is measured at rest. Internal: the package does not
 * export it.
 */
export function useCutTextOnKeyboardFocus(
	options: () => UseCutTextOnKeyboardFocusOptions
): CutTextOnKeyboardFocus {
	let cutText = $state<string | null>(null);
	let Tooltip = $state<UndescribedTooltipComponent | null>(cachedTooltip);

	$effect(() => {
		const { isEnabled } = options();
		if (!isEnabled) {
			return;
		}
		trackInteractionModality();
		if (Tooltip == null) {
			let isCurrent = true;
			void loadUndescribedTooltip().then((loaded) => {
				if (isCurrent && loaded != null) {
					Tooltip = loaded;
				}
			});
			return () => {
				isCurrent = false;
			};
		}
	});

	function hide(): void {
		cutText = null;
	}

	function onfocus(event: FocusEvent): void {
		const { anchor, measure, isEnabled, isSuppressed } = options();
		const measured = measure ?? anchor;
		const target = event.target;
		if (
			!isEnabled ||
			anchor == null ||
			measured == null ||
			!isElement(target) ||
			!anchor.contains(target) ||
			!target.matches(':focus-visible') ||
			getInteractionModality(anchor) !== 'keyboard'
		) {
			return;
		}
		const text = visibleText(measured);
		const isCut = text !== '' && !(isSuppressed?.(anchor) ?? false) && isTextCut(measured);
		cutText = isCut ? text : null;
	}

	function onblur(event: FocusEvent): void {
		const { anchor } = options();
		const next = event.relatedTarget;
		if (isElement(next) && anchor?.contains(next)) {
			return;
		}
		cutText = null;
	}

	return {
		get cutText() {
			return cutText;
		},
		get Tooltip() {
			return Tooltip;
		},
		hide,
		onfocus,
		onblur,
		onpointerdown: hide
	};
}
