// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file layout-container-context.svelte.ts
 * @input Layer-scoped Svelte context
 * @output Exports LayoutContainerContext, useLayoutContainer, and the LayoutContainer type
 * @position Names the container a Layout sits in: a card, a dialog, or a
 *   bottom sheet.
 */

import { Context } from '../../internal/context.js';

/** A container that names itself to the Layout inside it. */
export type LayoutContainer = 'card' | 'dialog' | 'bottom-sheet';

export const LayoutContainerContext = new Context<() => LayoutContainer | null>(
	'astryx.layoutContainer'
);

export function useLayoutContainer(): () => LayoutContainer | null {
	return LayoutContainerContext.getOr(() => null);
}
