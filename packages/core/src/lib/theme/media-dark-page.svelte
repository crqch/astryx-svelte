<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import { Context } from '../internal/context.js';
	import { mediaDarkPageAttribute } from '../private-attributes/media-dark-page.js';

	/**
	 * The media side a surface takes on a dark page, or `null` when it takes
	 * none. Toast renders `<MediaDarkPage>` around its `<MediaTheme>` so a dark
	 * page draws the surface on that side before any script measures it.
	 *
	 * @internal Not exported from the theme barrel.
	 */
	const MediaDarkPageContext = new Context<() => 'dark' | 'light' | null>('astryx.media-dark-page');

	/**
	 * For `<MediaTheme>`: getter for the attribute naming its dark-page side, or
	 * `null`. Must be called during component initialisation.
	 */
	export function useMediaDarkPageAttribute(): () => Record<string, string> | null {
		const getSide = MediaDarkPageContext.getOr(null);
		return () => {
			const side = getSide?.() ?? null;
			return side == null ? null : mediaDarkPageAttribute(side);
		};
	}

	interface MediaDarkPageProps {
		side: 'dark' | 'light' | null;
		children: Snippet;
	}
</script>

<script lang="ts">
	const { side, children }: MediaDarkPageProps = $props();

	MediaDarkPageContext.set(() => side);
</script>

{@render children()}
