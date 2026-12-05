// Copyright (c) Meta Platforms, Inc. and affiliates.
/**
 * @file clipboard-copy.ts
 * @input Core's clipboard hook with its failed-write state
 * @output `@astryx-sv/core/internal/clipboard-copy`: useClipboardCopy and
 *   its option and return types, re-exported by name for Lab components
 * @position An internal entry reserved for Astryx's own packages.
 */
export {
	useClipboardCopy,
	type UseClipboardCopyOptions,
	type UseClipboardCopyReturn
} from '../hooks/use-clipboard.svelte.js';
