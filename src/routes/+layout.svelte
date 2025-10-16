<script lang="ts">
	import CookieBanner from '$lib/components/CookieBanner.svelte';
	import '../app.css';

	let { children } = $props();
</script>

<div
	class="flex min-h-dvh w-dvw items-center justify-center p-4"
	style="font-family:'HP Simplified'"
>
	{@render children()}

	BASE
</div>

<CookieBanner />
