<!-- src/routes/(dock)/favorites/+page.svelte -->
<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import type { SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import { formatDate } from '#lib/dates.js';
	import { enhance } from '$app/forms';
	import BaseLayout from '#lib/components/layout/BaseLayout.svelte';
	import NotFound from '#lib/components/ui/NotFound.svelte';
	import IconHeart from '~icons/fluent/heart-24-filled';
	import IconHeartBroken from '~icons/fluent/heart-broken-24-regular';
	import IconLocation from '~icons/fluent/location-24-regular';
	import IconTag from '~icons/fluent/tag-24-regular';
	import IconMapPin from '~icons/fluent/location-24-filled';
	import IconCalendar from '~icons/fluent/calendar-24-regular';
	import IconDelete from '~icons/fluent/delete-24-regular';
	import IconArrowRight from '~icons/fluent/arrow-right-24-regular';

	import OptimizedLogoImage from '#lib/components/images/OptimizedLogoImage.svelte';
	import OptimizedLocationImage from '#lib/components/images/OptimizedLocationImage.svelte';

	let { data } = $props();

	// Track which locations are being removed
	const removingIds = new SvelteSet<string>();

	const handleRemove =
		(locationId: string): SubmitFunction =>
		() => {
			removingIds.add(locationId);
			return async ({ update, result }) => {
				await update();
				// On success the favorite disappears with the reload; otherwise show it again.
				if (result.type !== 'success') removingIds.delete(locationId);
			};
		};

	const description = $derived(
		`${data.favorites.length} ${data.favorites.length === 1 ? 'location' : 'locations'} saved`
	);
</script>

<svelte:head>
	<title>My Favorite Locations</title>
</svelte:head>

<BaseLayout title="My Favorite Locations" {description} icon={IconHeart}>
	{#if data.favorites.length === 0}
		<NotFound
			icon={IconHeartBroken}
			title="No favorites yet"
			description="Start exploring locations and tap the heart icon to save your favorites here"
			actionLabel="Browse Locations"
			actionHref="/locations"
			actionIcon={IconLocation}
		/>
	{:else}
		<!-- Favorites Grid -->
		<div class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
			{#each data.favorites as favorite (favorite.locationId)}
				{@const isRemoving = removingIds.has(favorite.locationId)}
				<div
					class="group card relative overflow-hidden bg-base-100 transition-all duration-200 hover:border-primary/50"
					class:opacity-50={isRemoving}
					class:pointer-events-none={isRemoving}
				>
					<!-- Background Image -->
					<div class="relative h-48 bg-linear-to-br from-primary/20 via-primary/10 to-base-200">
						{#if favorite.locationImage}
							<OptimizedLocationImage
								src={favorite.locationImage}
								alt={favorite.location.name}
								class="h-full w-full"
							/>

							<div class="absolute inset-0 bg-linear-to-t from-base-100 to-transparent"></div>
						{:else}
							<div class="absolute inset-0 bg-linear-to-br from-primary/30 to-base-300/50"></div>
						{/if}

						<!-- Remove Button -->
						<form
							method="POST"
							action="?/removeFavorite"
							use:enhance={handleRemove(favorite.locationId)}
							class="absolute top-3 right-3 z-10"
							onclick={(e) => e.stopPropagation()}
						>
							<input type="hidden" name="locationId" value={favorite.locationId} />
							<button
								type="submit"
								disabled={isRemoving}
								class="btn btn-circle border-0 bg-base-100/90 backdrop-blur-sm btn-sm hover:bg-error hover:text-error-content"
								class:loading={isRemoving}
								aria-label="Remove from favorites"
							>
								{#if !isRemoving}
									<IconDelete class="size-4" />
								{/if}
							</button>
						</form>

						<!-- Business Logo -->
						<div class="absolute bottom-0 left-4 translate-y-1/2">
							<OptimizedLogoImage
								src={favorite.business.logo!.url}
								alt={favorite.businessName}
								size="sm"
								shape="square"
								priority={true}
							/>
						</div>
					</div>

					<!-- Content -->
					<div class="card-body p-5 pt-10">
						<!-- Business Name -->
						<p class="mb-1 text-sm font-medium text-primary">
							{favorite.businessName}
						</p>

						<!-- Location Name -->
						<h3 class="mb-3 line-clamp-1 text-xl font-bold">
							{favorite.location.name}
						</h3>

						<!-- Address -->
						<div class="mb-4 flex items-start gap-2">
							<IconMapPin class="mt-0.5 size-4 shrink-0 text-base-content/60" />
							<p class="line-clamp-2 text-sm text-base-content/70">
								{favorite.location.address}, {favorite.location.city}
								{#if favorite.location.province}, {favorite.location.province}{/if}
							</p>
						</div>

						<!-- Stats -->
						<div class="flex flex-wrap items-center gap-4 text-sm">
							<div class="flex items-center gap-1.5">
								<IconTag class="size-4 text-base-content/60" />
								<span class="font-semibold">
									{favorite.offerCount}
									{favorite.offerCount === 1 ? 'offer' : 'offers'}
								</span>
							</div>
							<div class="flex items-center gap-1.5 text-base-content/60">
								<IconCalendar class="size-4" />
								<span>
									Added {formatDate(favorite.favoritedAt)}
								</span>
							</div>
						</div>
					</div>

					<!-- Hover Arrow -->
					<div
						class="pointer-events-none absolute right-5 bottom-5 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
					>
						<div
							class="flex size-10 items-center justify-center rounded-full bg-primary text-primary-content"
						>
							<IconArrowRight class="size-5" />
						</div>
					</div>

					<!-- Whole card opens the location; the remove form sits above it. -->
					<a
						href={resolve('/(dock)/locations/[id]', { id: favorite.locationId })}
						class="absolute inset-0 z-0"
						aria-label={`Open ${favorite.location.name}`}
					></a>
				</div>
			{/each}
		</div>
	{/if}
</BaseLayout>
