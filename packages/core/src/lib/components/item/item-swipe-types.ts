import type { Snippet } from 'svelte';
import type { ItemSwipeActionVariant, ItemSwipeBehavior } from '../swipe/swipe-host.js';

export type { ItemSwipeActionVariant, ItemSwipeBehavior };

/**
 * Ported from Astryx's `Item/Item.tsx` deprecated swipe types.
 *
 * Kept beside the component rather than in its `<script module>` so helpers can
 * import them without importing the component module. Upstream declares them in
 * `Item.tsx`; the public surface is unchanged because `item.svelte` re-exports
 * each one.
 */

/**
 * @deprecated Use `SwipeAction`, whose `id` is required and whose
 * `onActivate` receives the action's `id` and the row's `itemKey`.
 */
export interface ItemSwipeAction {
	id?: string;
	label: string;
	icon?: Snippet;
	onActivate: () => void | Promise<void>;
	isDisabled?: boolean;
	/** @default 'accent' */
	variant?: ItemSwipeActionVariant;
	/** @default false */
	hasRemoval?: boolean;
}

/** @deprecated Use `CreateSwipeOptions`. */
export interface ItemSwipeActions {
	leading?: ItemSwipeAction[];
	trailing?: ItemSwipeAction[];
}
