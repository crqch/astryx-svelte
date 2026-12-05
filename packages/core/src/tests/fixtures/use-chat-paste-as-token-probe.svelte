<script lang="ts">
	import InternationalizationProvider from '$lib/i18n/internationalization-provider.svelte';
	import type { Locale, Overrides } from '$lib/i18n/types.js';
	import type { UseChatPasteAsTokenOptions } from '$lib/components/chat/use-chat-paste-as-token.js';
	import UseChatPasteAsTokenInner from './use-chat-paste-as-token-inner.svelte';

	interface Props {
		options: UseChatPasteAsTokenOptions;
		locale?: Locale;
		overrides?: Overrides;
	}

	const { options, locale, overrides }: Props = $props();

	let inner = $state<{
		api: ReturnType<
			typeof import('$lib/components/chat/use-chat-paste-as-token.js').useChatPasteAsToken
		>;
	} | null>(null);

	export function onPaste(event: ClipboardEvent, text: string): boolean {
		if (!inner) {
			throw new Error('UseChatPasteAsTokenInner has not mounted');
		}
		return inner.api.onPaste(event, text);
	}
</script>

{#if locale != null}
	<InternationalizationProvider {locale} {overrides}>
		<UseChatPasteAsTokenInner bind:this={inner} {options} />
	</InternationalizationProvider>
{:else}
	<UseChatPasteAsTokenInner bind:this={inner} {options} />
{/if}
