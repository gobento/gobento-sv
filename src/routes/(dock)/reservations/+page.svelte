<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { fly } from 'svelte/transition';
	import IconBag from '~icons/fluent/shopping-bag-24-regular';
	import IconClock from '~icons/fluent/clock-24-regular';
	import IconHistory from '~icons/fluent/history-24-regular';
	import IconChevron from '~icons/fluent/chevron-right-24-regular';
	import IconReceipt from '~icons/fluent/receipt-24-regular';
	import IconSearch from '~icons/fluent/search-24-regular';
	import BaseLayout from '#lib/components/layout/BaseLayout.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import BusinessLogo from '#lib/components/reservations/BusinessLogo.svelte';
	import { formatPickupWindow, pickupPhase } from '#lib/components/reservations/pickup.js';
	import { receiptSubmit } from '#lib/components/reservations/receipt.js';
	import { RESERVATION_STATUS } from '#lib/statuses.js';
	import { formatPrice } from '#lib/util.js';
	import { formatMonthYear } from '#lib/dates.js';
	import IconStar from '~icons/fluent/star-24-filled';

	let { data } = $props();

	type View = 'upcoming' | 'past';

	let view = $state<View>('upcoming');
	let receiptPendingId = $state<string | null>(null);
	let now = $state(Date.now());
	let search = $state('');
	let pastStatus = $state<'all' | 'completed' | 'claimed' | 'expired'>('all');

	// Keeps "Today"/"Ready now" honest while the page stays open.
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 30_000);
		return () => clearInterval(timer);
	});

	const matchesSearch = (reservation: (typeof data.reservations)[number]) => {
		const term = search.trim().toLowerCase();
		if (!term) return true;
		return `${reservation.offerName} ${reservation.businessName} ${reservation.city ?? ''}`
			.toLowerCase()
			.includes(term);
	};

	const upcoming = $derived(
		data.reservations
			.filter((reservation) => reservation.status === 'active' && matchesSearch(reservation))
			.toSorted((a, b) => a.pickupFrom.getTime() - b.pickupFrom.getTime())
	);
	const past = $derived(
		data.reservations
			.filter((reservation) => reservation.status !== 'active' && matchesSearch(reservation))
			.filter((reservation) => pastStatus === 'all' || reservation.status === pastStatus)
	);
	const shown = $derived(view === 'upcoming' ? upcoming : past);
	/** The soonest pickup still worth walking to, for the spotlight. */
	const nextUpcoming = $derived(
		upcoming.find((reservation) => reservation.pickupUntil.getTime() > now) ?? null
	);

	const pastStatusOptions = $derived([
		{
			value: 'all' as const,
			label: 'All',
			count: data.reservations.filter((r) => r.status !== 'active').length
		},
		{
			value: 'completed' as const,
			label: 'Completed',
			count: data.reservations.filter((r) => r.status === 'completed').length
		},
		{
			value: 'claimed' as const,
			label: 'Claimed',
			count: data.reservations.filter((r) => r.status === 'claimed').length
		},
		{
			value: 'expired' as const,
			label: 'Expired',
			count: data.reservations.filter((r) => r.status === 'expired').length
		}
	]);

	/** Same month bucket, for the separators in the past list. */
	function monthKey(reservation: (typeof data.reservations)[number]): string {
		return `${reservation.pickupFrom.getFullYear()}-${reservation.pickupFrom.getMonth()}`;
	}

	/** "Open now", "in 2 h 10 min" or "in 3 days" for the spotlight badge. */
	function countdown(from: Date, until: Date): string {
		if (now >= from.getTime() && now <= until.getTime()) return 'Open now';
		const minutes = Math.max(0, Math.round((from.getTime() - now) / 60_000));
		if (minutes < 60) return `in ${minutes} min`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `in ${hours} h ${minutes % 60 ? `${minutes % 60} min` : ''}`.trim();
		return `in ${Math.round(hours / 24)} days`;
	}

	const options = $derived([
		{
			value: 'upcoming' as const,
			label: data.isCharity ? 'To collect' : 'Upcoming',
			count: upcoming.length
		},
		{
			value: 'past' as const,
			label: data.isCharity ? 'Collected' : 'Past',
			count: past.length
		}
	]);
</script>

<BaseLayout
	title={data.isCharity ? 'Pickups' : 'Orders'}
	description={data.isCharity
		? 'Donated food you have booked for collection'
		: 'Your reserved bags and pickup tickets'}
	icon={IconBag}
>
	<Segmented
		{options}
		bind:value={view}
		label={data.isCharity ? 'Filter pickups' : 'Filter orders'}
		class="sm:max-w-sm"
	/>

	<label class="input mt-4 w-full rounded-full border-base-300/70 shadow-soft sm:max-w-sm">
		<IconSearch class="size-5 text-base-content/50" />
		<input
			type="search"
			placeholder={data.isCharity ? 'Search pickups or shops' : 'Search orders or shops'}
			aria-label={data.isCharity ? 'Search pickups' : 'Search orders'}
			autocomplete="off"
			enterkeyhint="search"
			bind:value={search}
		/>
	</label>

	{#if view === 'past'}
		<div class="rail mt-4 gap-2" role="group" aria-label="Filter past orders by status">
			{#each pastStatusOptions as option (option.value)}
				<button
					type="button"
					aria-pressed={pastStatus === option.value}
					class="flex h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-bold transition-colors {pastStatus ===
					option.value
						? 'border-primary bg-primary text-primary-content'
						: 'border-base-300/70 bg-base-100 text-base-content/75 hover:border-primary/40'}"
					onclick={() => (pastStatus = option.value)}
				>
					{option.label}
					<span class="tabular text-xs opacity-70">{option.count}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if view === 'upcoming' && nextUpcoming}
		<a
			href={resolve('/(dock)/reservations/[id]', { id: nextUpcoming.id })}
			class="surface pressable mt-4 flex items-center gap-3 border-primary/30 p-4"
		>
			<span class="rounded-xl bg-primary/10 p-2.5 text-primary">
				<IconClock class="size-6" />
			</span>
			<span class="min-w-0 flex-1">
				<span class="text-[11px] font-extrabold tracking-wider text-primary uppercase">
					Next pickup
				</span>
				<span class="block truncate font-extrabold">{nextUpcoming.offerName}</span>
				<span class="block truncate text-sm text-base-content/60">
					{nextUpcoming.businessName} · {formatPickupWindow(
						nextUpcoming.pickupFrom,
						nextUpcoming.pickupUntil,
						now
					)}
				</span>
			</span>
			<span class="badge shrink-0 badge-primary">
				{countdown(nextUpcoming.pickupFrom, nextUpcoming.pickupUntil)}
			</span>
		</a>
	{/if}

	{#key `${view}-${pastStatus}`}
		<div in:fly={{ y: 10, duration: 220 }}>
			{#if shown.length === 0}
				{#if search.trim() || (view === 'past' && pastStatus !== 'all')}
					<div class="surface p-8 text-center">
						<p class="font-extrabold">Nothing matches</p>
						<p class="mt-1 text-sm text-base-content/60">
							Try another name, or clear the filters to see everything again.
						</p>
						<button
							type="button"
							class="btn mt-4 btn-outline btn-sm"
							onclick={() => {
								search = '';
								pastStatus = 'all';
							}}
						>
							Clear filters
						</button>
					</div>
				{:else if view === 'upcoming'}
					<EmptyState
						icon={IconBag}
						title={data.isCharity ? 'Nothing to collect yet' : 'Nothing to pick up yet'}
						description={data.isCharity
							? 'Accepted donations and regular gifts show up here with their pickup tickets.'
							: 'Reserve a surprise bag nearby and your pickup ticket will show up here.'}
						actionLabel="Discover offers"
						actionHref={resolve('/(dock)/discover')}
						actionIcon={IconSearch}
					/>
				{:else}
					<EmptyState
						icon={IconHistory}
						tone="muted"
						title={data.isCharity ? 'No past pickups' : 'No past orders'}
						description={data.isCharity
							? 'Food you have collected for the charity will be listed here.'
							: 'Bags you have collected will be listed here, together with their receipts.'}
						actionLabel={data.isCharity ? 'Find donations' : 'Discover offers'}
						actionHref={data.isCharity ? resolve('/(dock)/donations') : resolve('/(dock)/discover')}
						actionIcon={IconSearch}
					/>
				{/if}
			{:else}
				<ul class="grid grid-cols-1 gap-3 lg:grid-cols-2">
					{#each shown as reservation, i (reservation.id)}
						{#if view === 'past' && (i === 0 || monthKey(shown[i - 1]) !== monthKey(reservation))}
							<li class="col-span-full mt-4 first:mt-0">
								<h2
									class="px-1 text-xs font-extrabold tracking-wider text-base-content/50 uppercase"
								>
									{formatMonthYear(reservation.pickupFrom)}
								</h2>
							</li>
						{/if}
						{@const ready =
							reservation.status === 'active' &&
							pickupPhase(reservation.pickupFrom, reservation.pickupUntil, now) === 'open'}
						<li class="surface flex animate-rise-in flex-col stagger" style:--i={Math.min(i, 8)}>
							<a
								href={resolve('/(dock)/reservations/[id]', { id: reservation.id })}
								class="flex flex-1 items-start gap-3 rounded-t-box p-4 transition-colors hover:bg-base-200/50"
							>
								<BusinessLogo src={reservation.logoUrl} priority={i < 4} />
								<div class="min-w-0 flex-1">
									<div class="flex items-start justify-between gap-2">
										<h2 class="truncate leading-snug font-extrabold">{reservation.offerName}</h2>
										{#if ready}
											<span class="badge shrink-0 gap-1 badge-sm badge-success">
												<span class="size-1.5 animate-pulse rounded-full bg-current"></span>
												Ready now
											</span>
										{:else}
											<StatusBadge
												map={RESERVATION_STATUS}
												status={reservation.status}
												class="shrink-0"
											/>
										{/if}
									</div>
									<p class="truncate text-sm text-base-content/60">
										{reservation.businessName}{#if reservation.city}
											· {reservation.city}{/if}
									</p>
									<p
										class="tabular mt-2 flex items-center gap-1.5 text-sm font-bold {reservation.status ===
										'active'
											? 'text-primary'
											: 'text-base-content/70'}"
									>
										<IconClock class="size-4 shrink-0" />
										{formatPickupWindow(reservation.pickupFrom, reservation.pickupUntil, now)}
									</p>
								</div>
							</a>

							<div
								class="flex min-h-12 flex-wrap items-center justify-between gap-2 border-t border-base-300/70 py-1 ps-4 pe-2"
							>
								<span class="flex min-w-0 items-center gap-2">
									<span class="tabular truncate font-extrabold">
										{reservation.price === null
											? 'Donation'
											: formatPrice(reservation.price, reservation.currency)}
									</span>
									{#if (reservation.status === 'completed' || reservation.status === 'claimed') && !reservation.reviewed}
										<span class="badge gap-1 badge-sm badge-primary">
											<IconStar class="size-3" />
											Rate
										</span>
									{/if}
								</span>
								<div class="flex items-center">
									{#if !data.isCharity}
										<form
											method="POST"
											action="?/downloadReceipt"
											use:enhance={receiptSubmit(
												(pending) => (receiptPendingId = pending ? reservation.id : null)
											)}
										>
											<input type="hidden" name="reservationId" value={reservation.id} />
											<Button
												type="submit"
												variant="ghost"
												size="sm"
												icon={IconReceipt}
												class="min-h-11"
												loading={receiptPendingId === reservation.id}
												disabled={receiptPendingId !== null}
												aria-label="Download receipt for {reservation.offerName}"
											>
												Receipt
											</Button>
										</form>
									{/if}
									<Button
										href={resolve('/(dock)/reservations/[id]', { id: reservation.id })}
										variant="ghost"
										size="sm"
										iconRight={IconChevron}
										class="min-h-11 text-primary"
									>
										{reservation.status === 'active' ? 'Ticket' : 'Details'}
									</Button>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/key}
</BaseLayout>
