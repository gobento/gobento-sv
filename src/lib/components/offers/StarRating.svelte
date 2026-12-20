<!-- Stars for a rating, with an optional numeric value and review count. -->
<script lang="ts">
	import IconStar from '~icons/fluent/star-24-filled';
	import IconStarHalf from '~icons/fluent/star-half-24-filled';
	import IconStarEmpty from '~icons/fluent/star-24-regular';

	interface Props {
		rating: number;
		/** Show the numeric average next to the stars. */
		showValue?: boolean;
		/** Show the number of reviews in parentheses. */
		count?: number;
		size?: 'sm' | 'md' | 'lg';
		class?: string;
	}

	let { rating, showValue = false, count, size = 'md', class: className = '' }: Props = $props();

	const stars = [1, 2, 3, 4, 5];
	const starClass = $derived(size === 'sm' ? 'size-3.5' : size === 'lg' ? 'size-6' : 'size-4.5');
	function fillFor(index: number): 'full' | 'half' | 'empty' {
		if (rating >= index) return 'full';
		if (rating >= index - 0.5) return 'half';
		return 'empty';
	}
</script>

<span
	class="inline-flex items-center gap-0.5 {className}"
	role="img"
	aria-label="{rating.toFixed(1)} out of 5 stars{count !== undefined ? `, ${count} reviews` : ''}"
>
	{#each stars as star (star)}
		{#if fillFor(star) === 'full'}
			<IconStar class="{starClass} text-warning" aria-hidden="true" />
		{:else if fillFor(star) === 'half'}
			<IconStarHalf class="{starClass} text-warning" aria-hidden="true" />
		{:else}
			<IconStarEmpty class="{starClass} text-base-content/25" aria-hidden="true" />
		{/if}
	{/each}
	{#if showValue}
		<span class="tabular ms-1 text-sm font-extrabold">{rating.toFixed(1)}</span>
	{/if}
	{#if count !== undefined}
		<span class="ms-0.5 text-xs text-base-content/60"
			>({count} {count === 1 ? 'review' : 'reviews'})</span
		>
	{/if}
</span>
