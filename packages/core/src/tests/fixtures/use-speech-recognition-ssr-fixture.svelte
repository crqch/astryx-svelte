<script lang="ts">
	import ChatDictationButton from '$lib/components/chat/chat-dictation-button.svelte';
	import { useSpeechRecognition } from '$lib/components/chat/use-speech-recognition.svelte.js';

	const dictation = useSpeechRecognition();
</script>

<div>
	<ChatDictationButton {dictation} />
</div>
