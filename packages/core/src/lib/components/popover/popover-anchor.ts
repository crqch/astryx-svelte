// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file popover-anchor.ts
 * @input A caller's `anchorRef` (Element | null, or React-style RefObject)
 * @output resolvePopoverAnchor
 * @position Internal to Popover; usePopover binds the element it resolves as
 *   the layer's CSS anchor, apart from the trigger
 *
 * Ported from Astryx's `Popover/popoverAnchor.ts`.
 */

import { warnOnce } from '../../utils/dev-warning.js';

export type PopoverAnchorOption = Element | null | { readonly current: Element | null };

/** The element `anchorOption` holds now, or `null` when it holds none in a document. */
export function resolvePopoverAnchor(anchorOption: PopoverAnchorOption): Element | null {
	const element =
		anchorOption != null && 'current' in anchorOption ? anchorOption.current : anchorOption;
	if (element == null || !element.isConnected) {
		return null;
	}
	// A shape or a nested `<svg>` inside an `<svg>` has no CSS box. It cannot
	// be an anchor, so the popover sits at the viewport corner. An `<svg>`
	// whose parent is HTML or `<foreignObject>` has a box.
	if (process.env.NODE_ENV !== 'production') {
		const svg = 'http://www.w3.org/2000/svg';
		const parent = element.parentElement;
		if (
			element.namespaceURI === svg &&
			parent?.namespaceURI === svg &&
			parent.localName !== 'foreignObject'
		) {
			warnOnce(
				'usePopover:anchor-svg-shape',
				'usePopover',
				'`anchorRef` holds a shape or a nested <svg> inside an <svg>, which has ' +
					'no CSS box, so the popover cannot sit on it. Anchor to the ' +
					'outermost <svg> element or to an HTML element placed over it.'
			);
		}
	}
	return element;
}
