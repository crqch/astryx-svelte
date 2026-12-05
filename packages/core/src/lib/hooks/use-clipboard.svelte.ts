import { useAnnounce } from './use-announce.js';

/**
 * Ported from Astryx's `hooks/useClipboard.ts`.
 *
 * Owns the copy-to-clipboard behavior shared by `CodeBlock` and `Timestamp` —
 * the clipboard write, the transient "copied" flag with its reset timer, and
 * the polite screen-reader announcement — so each call site is a thin control
 * over one implementation instead of re-deriving the timer/announce details
 * independently.
 */

const DEFAULT_RESET_AFTER_MS = 2000;

/**
 * Whether this document may use the async Clipboard API to write. A frame
 * whose permissions policy does not allow `clipboard-write` (a sandboxed
 * viewer or an embed) refuses it, and the browser logs a policy violation for
 * each try. Without a policy API, the write is tried.
 */
function clipboardWriteAllowed(): boolean {
	const doc = document as Document & {
		permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
		featurePolicy?: { allowsFeature?: (feature: string) => boolean };
	};
	const policy = doc.permissionsPolicy ?? doc.featurePolicy;
	return typeof policy?.allowsFeature === 'function'
		? policy.allowsFeature('clipboard-write')
		: true;
}

/**
 * Copy text with the browser's copy command, which a click can still run where
 * the async Clipboard API is refused. The text goes in through the `copy` event
 * the command fires, so no element takes focus or the selection: a control in
 * a hover card or an open modal dialog keeps both.
 * @throws when the browser does not copy
 */
function copyThroughCopyCommand(text: string): void {
	const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } })
		.userActivation;
	if (activation?.isActive === false) {
		throw new Error('The copy command runs only in a click or a key press.');
	}
	let written = false;
	const write = (event: ClipboardEvent): void => {
		if (event.clipboardData == null) {
			return;
		}
		event.clipboardData.setData('text/plain', text);
		event.preventDefault();
		// The copy is the hook's own, so the page's copy handlers do not change it.
		event.stopImmediatePropagation();
		written = true;
	};
	window.addEventListener('copy', write, true);
	let copied: boolean;
	try {
		copied = document.execCommand('copy');
	} finally {
		window.removeEventListener('copy', write, true);
	}
	if (!copied || !written) {
		throw new Error('The browser did not copy the text.');
	}
}

/**
 * The async Clipboard API comes first. Where the frame refuses it, the copy
 * command copies instead: the policy says so before a try, which the browser
 * would log as a violation, and a write the browser refuses says so after.
 */
async function writeClipboardText(text: string): Promise<void> {
	if (!clipboardWriteAllowed()) {
		copyThroughCopyCommand(text);
		return;
	}
	try {
		await navigator.clipboard.writeText(text);
	} catch (error) {
		if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
			throw error;
		}
		try {
			copyThroughCopyCommand(text);
		} catch {
			// The browser's refusal says more than the copy command's failure.
			throw error;
		}
	}
}

/**
 * Options for {@link useClipboard}.
 */
export interface UseClipboardOptions {
	/**
	 * Message announced to a polite live region on a successful copy. Swapping a
	 * control's `aria-label` alone is not reliably announced by screen readers,
	 * so pass the localized confirmation (e.g. "Copied") to have it spoken.
	 * Omit to skip the announcement.
	 */
	announce?: string;
	/**
	 * Milliseconds `isCopied` stays true after a successful copy before it
	 * reverts to false.
	 * @default 2000
	 */
	resetAfterMs?: number;
}

/**
 * Return value of {@link useClipboard}.
 */
export interface UseClipboardReturn {
	/**
	 * Write `text` to the clipboard. On success, flips `isCopied` to true,
	 * announces the configured message, and (re)starts the reset timer;
	 * resolves `true`. Where the frame refuses the async Clipboard API, or the
	 * browser refuses the write, the text is copied with the browser copy
	 * command inside the reader's click or key press. A failed write is a silent
	 * no-op that leaves the copied state unchanged and resolves `false`.
	 */
	copy: (text: string) => Promise<boolean>;
	/** True for `resetAfterMs` after the most recent successful copy. */
	readonly isCopied: boolean;
}

/**
 * Options of {@link useClipboardCopy}: the public options plus what a
 * component needs to report a failed write.
 */
export interface UseClipboardCopyOptions extends UseClipboardOptions {
	/** Message announced to the assertive live region when a write fails. */
	announceFailure?: string;
	/**
	 * Called once with the rejection when a write fails. `copy` still resolves
	 * `false`, and `isCopied` is unchanged.
	 */
	onError?: (error: unknown) => void;
}

/** Return value of {@link useClipboardCopy}. */
export interface UseClipboardCopyReturn extends UseClipboardReturn {
	/**
	 * True for `resetAfterMs` after the most recent write failed, until a write
	 * succeeds.
	 */
	readonly isFailed: boolean;
}

/**
 * Copy-to-clipboard behavior: the clipboard write, a transient `isCopied`
 * flag with its own reset timer, and an optional polite screen-reader
 * announcement.
 */
export function useClipboard(options: () => UseClipboardOptions = () => ({})): UseClipboardReturn {
	const result = useClipboardCopy(options);
	return {
		copy: result.copy,
		get isCopied(): boolean {
			return result.isCopied;
		}
	};
}

/**
 * The body of {@link useClipboard}, plus the failed-write state a copy control
 * shows (CodeBlock's cross and its `onCopyError`). Not exported from the
 * package: the public hook's options and return type stay as they are.
 */
export function useClipboardCopy(
	options: () => UseClipboardCopyOptions = () => ({})
): UseClipboardCopyReturn {
	const announce = useAnnounce();

	let isCopied = $state(false);
	let isFailed = $state(false);
	let resetTimer: ReturnType<typeof setTimeout> | null = null;
	let failedTimer: ReturnType<typeof setTimeout> | null = null;
	let isMounted = true;

	$effect(() => {
		isMounted = true;
		return () => {
			isMounted = false;
			if (resetTimer != null) {
				clearTimeout(resetTimer);
			}
			if (failedTimer != null) {
				clearTimeout(failedTimer);
			}
		};
	});

	async function copy(text: string): Promise<boolean> {
		const {
			announce: announceMessage,
			announceFailure,
			resetAfterMs = DEFAULT_RESET_AFTER_MS,
			onError
		} = options();

		try {
			await writeClipboardText(text);
		} catch (error) {
			if (!isMounted) {
				onError?.(error);
				return false;
			}
			isFailed = true;
			if (failedTimer != null) {
				clearTimeout(failedTimer);
			}
			failedTimer = setTimeout(() => {
				failedTimer = null;
				isFailed = false;
			}, resetAfterMs);
			if (announceFailure) {
				announce(announceFailure, 'assertive');
			}
			onError?.(error);
			return false;
		}

		if (!isMounted) {
			return true;
		}
		if (failedTimer != null) {
			clearTimeout(failedTimer);
			failedTimer = null;
		}
		isFailed = false;
		isCopied = true;
		if (announceMessage) {
			announce(announceMessage);
		}
		if (resetTimer != null) {
			clearTimeout(resetTimer);
		}
		resetTimer = setTimeout(() => {
			resetTimer = null;
			isCopied = false;
		}, resetAfterMs);
		return true;
	}

	return {
		copy,
		get isCopied(): boolean {
			return isCopied;
		},
		get isFailed(): boolean {
			return isFailed;
		}
	};
}
