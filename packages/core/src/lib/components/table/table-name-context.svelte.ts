import { Context } from '../../internal/context.js';

export interface TableNameValue {
	label?: string;
	labelledBy?: string;
}

/**
 * The Table's own name, for the scroll region that names itself after it.
 * Internal to Table: the scroll wrapper is not given it as a prop, so it adds
 * nothing to the public table types.
 */
export const TableNameContext = new Context<() => TableNameValue | null>('astryx.table.name');
