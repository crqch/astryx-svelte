<script lang="ts">
	import {
		useChatPasteAsToken,
		type UseChatPasteAsTokenOptions,
		type UseChatPasteAsTokenReturn
	} from '$lib/components/chat/use-chat-paste-as-token.js';

	interface Props {
		options: UseChatPasteAsTokenOptions;
	}

	const { options }: Props = $props();

	export const api: UseChatPasteAsTokenReturn = useChatPasteAsToken(options);
</script>
