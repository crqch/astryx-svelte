<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import InternationalizationProvider from '$lib/i18n/internationalization-provider.svelte';
	import type { Locale, Overrides } from '$lib/i18n/types.js';
	import ChatComposerInput from '$lib/components/chat/chat-composer-input.svelte';

	interface Props extends ComponentProps<typeof ChatComposerInput> {
		locale: Locale;
		overrides?: Overrides;
	}

	const { locale, overrides, ...rest }: Props = $props();
</script>

<InternationalizationProvider {locale} {overrides}>
	<ChatComposerInput {...rest} />
</InternationalizationProvider>
