<!-- src/routes/(dock)/locations/+page.svelte -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatDate } from '#lib/dates.js';
	import IconAdd from '~icons/fluent/add-24-regular';
	import IconLocation from '~icons/fluent/location-24-regular';
	import IconTag from '~icons/fluent/tag-24-regular';
	import IconSearch from '~icons/fluent/search-24-regular';
	import IconBuilding from '~icons/fluent/building-24-regular';
	import BaseLayout from '#lib/components/layout/BaseLayout.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import OptimizedImage from '#lib/components/images/OptimizedImage.svelte';
	import IconClock from '~icons/fluent/clock-24-regular';
	import {
		dayLabel,
		hoursSummary,
		isOpenAt,
		parseOpeningHours,
		weekdayOf
	} from '#lib/openingHours.js';

	let { data } = $props();

	let searchQuery = $state('');
	const now = new Date();

	/** Parsed hours and "open now" per location, computed once per render. */
	const hoursById = $derived(
		new Map(
			data.locations.map((location) => {
				const hours = parseOpeningHours(location.openingHours);
				return [
					location.id,
					{
						hours,
						hasHours: Object.keys(hours).length > 0,
						openNow: Object.keys(hours).length > 0 ? isOpenAt(hours, now) : null,
						today: dayLabel(hours[weekdayOf(now)])
					}
				] as const;
			})
		)
	);

	const filteredLocations = $derived(
		data.locations.filter((location) => {
			const query = searchQuery.toLowerCase().trim();
			if (!query) return true;

			return (
				location.name.toLowerCase().includes(query) ||
				location.address.toLowerCase().includes(query) ||
				location.city.toLowerCase().includes(query) ||
				location.province?.toLowerCase().includes(query) ||
				location.country.toLowerCase().includes(query)
			);
		})
	);
</script>

<BaseLayout
	title="Business Locations"
	description="Manage your physical business locations"
	icon={IconBuilding}
>
	{#if data.locations.length > 0}
		<div class="mb-8 flex flex-col gap-3 sm:flex-row">
			<!-- Search -->
			<div class="relative flex-1">
				<IconSearch class="absolute top-1/2 start-3 size-4 -translate-y-1/2 text-base-content/40" />
				<input
					type="text"
					bind:value={searchQuery}
					placeholder="Search locations..."
					aria-label="Search locations"
					class="input-bordered input w-full ps-10"
				/>
			</div>

			<!-- Add Button -->
			<a href={resolve('/(dock)/locations/new')} class="btn gap-2 btn-primary">
				<IconAdd class="size-5" />
				<span>Add Location</span>
			</a>
		</div>
	{/if}

	{#if data.locations.length === 0}
		<!-- Empty State -->
		<EmptyState
			icon={IconLocation}
			title="No locations yet"
			description="Start by adding your first business location to begin creating and managing offers"
			actionLabel="Add Your First Location"
			actionHref={resolve('/(dock)/locations/new')}
			actionIcon={IconAdd}
		/>
	{:else if filteredLocations.length === 0}
		<!-- No Results -->
		<EmptyState
			icon={IconSearch}
			title="No locations found"
			description="Try adjusting your search"
		/>
	{:else}
		<!-- Locations Grid -->
		<div
			class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
		>
			{#each filteredLocations as location (location.id)}
				<div class="surface card overflow-hidden transition-colors hover:border-primary">
					<a href={resolve('/(dock)/locations/[id]', { id: location.id })}>
						<!-- Image Header -->
						<div class="relative h-32 bg-linear-to-br from-primary/20 via-primary/10 to-base-200">
							<OptimizedImage
								src={location.imageUrl}
								alt={location.name}
								class="absolute inset-0 h-full w-full object-cover"
							/>
							<div class="absolute inset-0 bg-linear-to-t from-base-100/60 to-transparent"></div>
							{#if hoursById.get(location.id)?.hasHours}
								<span
									class="absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold shadow-sm {hoursById.get(
										location.id
									)?.openNow
										? 'bg-success text-success-content'
										: 'bg-base-100/90 text-base-content/70'}"
								>
									<span class="size-1.5 rounded-full bg-current"></span>
									{hoursById.get(location.id)?.openNow ? 'Open now' : 'Closed now'}
								</span>
							{/if}
						</div>

						<!-- Content -->
						<div class="p-5">
							<!-- Location Name -->
							<h3 class="mb-3 leading-tight font-semibold">{location.name}</h3>

							<!-- Address -->
							<div class="mb-4 space-y-0.5 text-sm text-base-content/60">
								<p>{location.address}</p>
								<p>
									{location.city}{#if location.province}, {location.province}{/if}
									{#if location.zipCode}
										{location.zipCode}{/if}
								</p>
								<p>{location.country}</p>
							</div>
						</div></a
					>

					<div class="px-5 pb-5">
						<!-- Stats -->
						<div
							class="mb-4 flex items-center gap-4 border-t border-base-300 pt-4 text-xs text-base-content/50"
						>
							<div class="flex items-center gap-1.5">
								<IconTag class="size-4" />
								<span>{location.offerCount} {location.offerCount === 1 ? 'offer' : 'offers'}</span>
							</div>
							<span>•</span>
							<span>
								{formatDate(location.createdAt)}
							</span>
						</div>

						{#if hoursById.get(location.id)?.hasHours}
							<div class="mb-4 flex items-start gap-1.5 text-xs text-base-content/50">
								<IconClock class="mt-0.5 size-3.5 shrink-0" />
								<span class="line-clamp-2">
									Today {hoursById.get(location.id)?.today} ·
									{hoursSummary(hoursById.get(location.id)?.hours ?? {})}
								</span>
							</div>
						{/if}

						<!-- Action Button -->
						<a
							href={resolve(`/(dock)/offers/new?locationId=${location.id}`)}
							class="btn btn-block gap-2 btn-success"
						>
							<IconAdd class="size-4" />
							Create Offer
						</a>
					</div>
				</div>
			{/each}
		</div>

		<!-- Universal Offers -->
		{#if data.allLocationsOfferCount > 0}
			<div class="surface card mt-6 border-2 border-info">
				<div class="card-body p-5">
					<div class="mb-4 flex items-start gap-3">
						<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-info/10">
							<IconTag class="size-5 text-info" />
						</div>
						<div class="min-w-0 flex-1">
							<h3 class="mb-1 font-semibold">Universal Offers</h3>
							<p class="text-sm text-base-content/60">
								{data.allLocationsOfferCount}
								{data.allLocationsOfferCount === 1 ? 'offer' : 'offers'} available at all locations
							</p>
						</div>
					</div>
					<a href={resolve('/(dock)/offers')} class="btn btn-block gap-2 btn-ghost">
						View All Offers
						<span>→</span>
					</a>
				</div>
			</div>
		{/if}
	{/if}
</BaseLayout>
