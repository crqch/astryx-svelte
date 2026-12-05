<script lang="ts">
	import { markThemeNested } from '../../theme/theme-context.js';
	import ToastViewport from './toast-viewport.svelte';
	import ToastFallbackCapture from './toast-fallback-capture.svelte';

	/**
	 * The root mounted into the detached fallback container when `useToast()` is
	 * called with no `ToastViewport` ancestor. Mirrors upstream's
	 *
	 * ```jsx
	 * <ThemeNestingContext value={true}>
	 *   <ToastViewport><FallbackCapture /></ToastViewport>
	 * </ThemeNestingContext>
	 * ```
	 */
	markThemeNested();
</script>

<ToastViewport>
	<ToastFallbackCapture />
</ToastViewport>
