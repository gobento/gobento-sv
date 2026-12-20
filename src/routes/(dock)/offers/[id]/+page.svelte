<!-- src/routes/(dock)/offers/[id]/+page.svelte -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { deserialize } from '$app/forms';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import IconStore from '~icons/fluent/building-retail-24-regular';
	import IconFluentArrowRight24Filled from '~icons/fluent/arrow-right-24-filled';

	import IconWarning from '~icons/fluent/warning-24-regular';
	import IconShare from '~icons/fluent/share-24-regular';

	import OfferStatusCard from './OfferStatusCard.svelte';
	import PriceDisplay from '#lib/components/ui/PriceDisplay.svelte';
	import Seo from '#lib/components/layout/Seo.svelte';
	import OptimizedLocationImage from '#lib/components/images/OptimizedLocationImage.svelte';
	import OptimizedLogoImage from '#lib/components/images/OptimizedLogoImage.svelte';
	import LocationCard from '#lib/components/maps/LocationCard.svelte';
	import ComplaintModal from '#lib/components/complaints/ComplaintModal.svelte';
	import StarRating from '#lib/components/offers/StarRating.svelte';
	import { formatPrice } from '#lib/util.js';
	import { SvelteDate } from 'svelte/reactivity';

	let { data, form } = $props();

	let complaintOpen = $state(false);
	const complaintResult = $derived(form && 'complaint' in form ? form.complaint : null);

	// Re-open the modal to show the result after a complaint submission
	$effect(() => {
		if (complaintResult) {
			complaintOpen = true;
		}
	});

	let pickupDate = $state(new Date().toISOString().slice(0, 10));
	let minDate = $state('');
	let maxDate = $state('');

	/** Native share sheet where there is one, otherwise copy the link. */
	async function shareOffer() {
		const url = location.href;
		if ('share' in navigator) {
			try {
				await navigator.share({ title: data.offer.name, text: data.business.name, url });
				return;
			} catch {
				// Dismissed or unsupported: fall through to copying.
			}
		}
		try {
			await navigator.clipboard.writeText(url);
			toast.success('Link copied');
		} catch {
			toast.error('Could not copy the link');
		}
	}

	$effect(() => {
		const now = new Date();

		if (data.offer.isRecurring) {
			const tomorrow = new SvelteDate(now);
			tomorrow.setDate(tomorrow.getDate() + 1);

			minDate = tomorrow.toISOString().slice(0, 10);
			pickupDate = tomorrow.toISOString().slice(0, 10);

			if (data.offer.validUntil) {
				const validUntilDate = new Date(data.offer.validUntil);
				maxDate = validUntilDate.toISOString().slice(0, 10);
			}
		} else {
			// For one-time offers, pickup is today
			minDate = now.toISOString().slice(0, 10);
			pickupDate = now.toISOString().slice(0, 10);
			maxDate = now.toISOString().slice(0, 10);
		}
	});

	const getBusinessTypeLabel = (businessType: string) => {
		const labels: Record<string, string> = {
			bakery: 'Bakery',
			restaurant: 'Restaurant',
			cafe: 'Café',
			grocery: 'Grocery Store',
			supermarket: 'Supermarket',
			hotel: 'Hotel',
			catering: 'Catering',
			other: 'Business'
		};
		return labels[businessType] || labels.other;
	};

	const handleDelete = async () => {
		if (!confirm(`Delete "${data.offer.name}"? Reservations for it are removed too.`)) return;
		const body = new FormData();
		body.set('offerId', data.offer.id);
		const response = await fetch(`${resolve('/(dock)/offers')}?/deleteOffer`, {
			method: 'POST',
			headers: { 'x-sveltekit-action': 'true' },
			body
		});
		const result = deserialize(await response.text());
		if (result.type === 'success') {
			toast.success('Offer deleted');
			await goto(resolve('/(dock)/offers'), { replace: true });
		} else {
			const message =
				result.type === 'failure' && typeof result.data?.message === 'string'
					? result.data.message
					: 'Could not delete the offer';
			toast.error(message);
		}
	};

	// Create description for OG tags
	const offerDescription = $derived(
		data.offer.description ||
			`${data.offer.name} from ${data.business.name}. Save food and money! Original value ${formatPrice(data.offer.displayOriginalValue, data.business.country)}, now only ${formatPrice(data.offer.displayPrice, data.business.country)}.`
	);

	// Calculate savings
	const savingsPercent = $derived(
		Math.round(
			((data.offer.displayOriginalValue - data.offer.displayPrice) /
				data.offer.displayOriginalValue) *
				100
		)
	);

	// Determine image for OG
	const ogImage = $derived(data.offer.imageUrl || data.location?.imageUrl || data.logo.url);
</script>

<Seo
	title="{data.offer.name} · GoBento"
	description={offerDescription}
	image={ogImage}
	imageAlt="{data.offer.name} at {data.business.name}"
	type="product"
/>

<svelte:head>
	<!-- Product-specific OG tags -->
	<meta property="product:price:amount" content={data.offer.displayPrice.toString()} />
	<meta
		property="product:price:currency"
		content={data.business.country === 'Iran' ? 'IRR' : 'EUR'}
	/>
	<meta
		property="product:availability"
		content={data.offer.isActive ? 'in stock' : 'out of stock'}
	/>
	<meta property="product:condition" content="new" />

	<!-- Additional metadata -->
	{#if data.location}
		<meta property="og:locality" content={data.location.city} />
		<meta property="og:country-name" content={data.location.country} />
	{/if}
</svelte:head>

<!-- Offer Photo Header -->
<div class="mx-auto w-full max-w-3xl pb-10">
	{#if data.offer.imageUrl}
		<div
			class="relative h-56 overflow-hidden bg-linear-to-br from-primary/20 via-secondary/10 to-accent/10 lg:h-64"
		>
			<OptimizedLocationImage
				src={data.offer.imageUrl}
				alt={data.offer.name}
				priority={true}
				class="h-full w-full"
			/>
			<div
				class="absolute inset-0 bg-linear-to-t from-base-100 via-base-100/20 to-transparent"
			></div>
		</div>
	{/if}

	<!-- Business Info -->
	<a
		href={resolve('/(dock)/locations/[id]', { id: data.location?.id ?? data.business.id })}
		class="group flex cursor-pointer items-center gap-4 p-6 transition-colors"
	>
		<OptimizedLogoImage
			src={data.logo.url}
			alt={data.business.name}
			size="md"
			shape="square"
			priority={true}
		/>

		<div class="min-w-0 flex-1">
			{#if data.location}
				<div class="block truncate text-lg font-bold transition-colors group-hover:text-primary">
					{data.business.name} - {data.location.name}
				</div>
			{:else}
				<h2 class="truncate text-lg font-bold">
					{data.business.name}
				</h2>
			{/if}
			<div class="mt-1 text-sm text-base-content/60">
				{getBusinessTypeLabel(data.business.businessType)}
			</div>
		</div>

		<IconFluentArrowRight24Filled
			class="text-xl text-base-content/40 transition-all group-hover:translate-x-1 group-hover:text-primary"
		/>
	</a>

	<!-- Offer Name -->
	<div class="flex items-start justify-between gap-3 px-4 pt-6 sm:px-6">
		<h1 class="page-title min-w-0">
			{data.offer.name}
		</h1>
		<button
			type="button"
			class="btn mt-0.5 min-h-11 min-w-11 shrink-0 btn-circle btn-ghost"
			aria-label="Share this offer"
			onclick={shareOffer}
		>
			<IconShare class="size-5" />
		</button>
	</div>

	{#if data.rating.count > 0 || data.businessRating.count > 0}
		<div class="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 pt-2 text-sm sm:px-6">
			{#if data.rating.count > 0}
				<span class="flex items-center gap-2">
					<StarRating rating={data.rating.average} showValue count={data.rating.count} />
					<span class="text-base-content/60">this bag</span>
				</span>
			{/if}
			{#if data.businessRating.count > 0}
				<span class="flex items-center gap-2">
					<StarRating rating={data.businessRating.average} size="sm" />
					<span class="text-base-content/60">
						{data.businessRating.average.toFixed(1)} from {data.businessRating.count}
						{data.businessRating.count === 1 ? 'bag' : 'bags'} at {data.business.name}
					</span>
				</span>
			{/if}
		</div>
	{/if}

	<div class="px-4 sm:px-6">
		<PriceDisplay
			originalValue={data.offer.displayOriginalValue}
			price={data.offer.displayPrice}
			country={data.business.country}
			size="lg"
		/>
	</div>

	<!-- Pickup Location -->
	{#if data.location}
		<div class="px-4 sm:px-6">
			<LocationCard
				name={data.location.name}
				address={data.location.address}
				city={data.location.city}
				province={data.location.province}
				zipCode={data.location.zipCode}
				country={data.location.country}
				latitude={data.location.latitude}
				longitude={data.location.longitude}
			/>
		</div>
	{:else}
		<div class="flex items-center gap-3 px-4 sm:px-6">
			<div class="rounded-lg bg-linear-to-br from-primary/20 to-primary/10 p-2.5">
				<IconStore class="size-6 text-primary" />
			</div>
			<div>
				<h3 class="text-lg font-semibold">All Locations</h3>
				<p class="text-sm text-base-content/70">Can be picked up at any location</p>
			</div>
		</div>
	{/if}

	<div class="px-4 pt-6 sm:px-6">
		<!-- Status Card -->
		<OfferStatusCard
			isUser={data.isUser}
			isCharity={data.isCharity}
			isOwner={data.isOwner}
			offer={data.offer}
			userReservation={data.userReservation}
			isReserved={data.isReserved}
			isRecurring={data.offer.isRecurring}
			{pickupDate}
			{minDate}
			{maxDate}
			availability={data.availability}
			waitlist={data.waitlist}
			onPickupDateChange={(date) => (pickupDate = date)}
			onDelete={handleDelete}
		/>
	</div>

	{#if data.reviews.length > 0}
		<section class="px-4 pt-6 sm:px-6" aria-labelledby="reviews-title">
			<h2 id="reviews-title" class="text-lg font-extrabold">What people said</h2>
			<ul class="mt-3 space-y-3">
				{#each data.reviews as review (review.id)}
					<li class="surface p-4">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<span class="flex items-center gap-2">
								<StarRating rating={review.rating} size="sm" />
								<span class="text-sm font-bold">{review.authorName}</span>
							</span>
							<span class="text-xs text-base-content/50">
								{new Date(review.createdAt).toLocaleDateString()}
							</span>
						</div>
						{#if review.comment}
							<p class="mt-2 text-sm text-base-content/75">{review.comment}</p>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="mt-2 text-xs text-base-content/50">
				Only people who collected a bag here can review it.
			</p>
		</section>
	{:else}
		<section class="px-4 pt-6 sm:px-6" aria-labelledby="reviews-empty-title">
			<h2 id="reviews-empty-title" class="text-lg font-extrabold">What people said</h2>
			<p class="mt-1 text-sm text-base-content/60">
				No reviews yet. People can rate this bag after they collect one.
			</p>
		</section>
	{/if}

	{#if data.isUser}
		<div class="px-4 pt-6 pb-2 sm:px-6">
			<button
				type="button"
				class="btn w-full gap-2 btn-ghost text-base-content/60 btn-sm"
				onclick={() => (complaintOpen = true)}
			>
				<IconWarning class="size-5" />
				Report a problem with this offer
			</button>
		</div>

		<ComplaintModal
			bind:open={complaintOpen}
			targetName={data.offer.name}
			location={data.location}
			result={complaintResult}
		/>
	{/if}
</div>
