import { Context } from '../../internal/context.js';
import { getLastPointerType } from '../../utils/input-stream.js';
import { getInteractionModality } from '../../utils/interaction-modality.js';

/**
 * Ported from Astryx's `TopNav/TopNavContext.ts`.
 *
 * Which of `TopNav`'s three slots a child is rendering in. `TopNavMenu` and
 * `TopNavMegaMenu` read it and hand it to their popover as the `alignment`, so a
 * menu in the start slot opens flush left and one in the end slot flush right —
 * the slot name and the layer alignment share a vocabulary (`start`/`center`/
 * `end`) deliberately.
 *
 * Upstream's `TopNav/index.ts` does **not** re-export this file, so
 * `TopNavSlot`, the context and `useTopNavSlot` are all module-internal on both
 * sides — the `focusableSelector` rule this port already applies.
 */
export type TopNavSlot = 'start' | 'center' | 'end';

const TopNavSlotContext = new Context<() => TopNavSlot>('astryx.topNavSlot');

/** Stands in for React's `<TopNavSlotContext value={…}>`. */
export function setTopNavSlot(get: () => TopNavSlot): void {
	TopNavSlotContext.set(get);
}

/**
 * Read the enclosing `TopNav` slot.
 *
 * Call at component init and read the returned getter reactively. Defaults to
 * `'start'` outside any provider, as upstream's `createContext('start')` does.
 */
export function useTopNavSlot(): () => TopNavSlot {
	return TopNavSlotContext.getOr(() => 'start');
}

/**
 * Closes the TopNavMegaMenu panel that holds the content, returning focus to
 * its trigger; null outside a panel. Panel items call it on a pick.
 */
export const TopNavMegaMenuCloseContext = new Context<() => (() => void) | null>(
	'astryx.topNavMegaMenuClose'
);

export function setTopNavMegaMenuClose(get: () => (() => void) | null): void {
	TopNavMegaMenuCloseContext.set(get);
}

export function useTopNavMegaMenuClose(): () => (() => void) | null {
	return TopNavMegaMenuCloseContext.getOr(() => null);
}

/**
 * Whether the pick that just activated `node` closes its TopNav menu: a
 * keyboard pick and a finger or pen press do; a mouse or trackpad pick, or a
 * pointer pick whose type the shared input stream did not hear, does not.
 * It reads the shared modality and input-stream state at the click; with no
 * node, it reads the page's.
 */
export function pickCloses(node: Element | null): boolean {
	if (getInteractionModality(node) === 'keyboard') {
		return true;
	}
	const view = node?.ownerDocument.defaultView ?? (typeof window === 'undefined' ? null : window);
	const type = view == null ? null : getLastPointerType(view);
	return type === 'touch' || type === 'pen';
}
