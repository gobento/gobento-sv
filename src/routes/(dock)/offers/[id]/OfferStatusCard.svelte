<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { formatDate } from '#lib/util.js';
	import IconBell from '~icons/fluent/alert-24-regular';
	import IconCheckmark from '~icons/fluent/checkmark-circle-24-filled';
	import IconLock from '~icons/fluent/lock-closed-24-filled';
	import IconClock from '~icons/fluent/clock-24-regular';
	import IconCalendar from '~icons/fluent/calendar-24-regular';
	import IconArrowRight from '~icons/fluent/arrow-right-24-filled';
	import IconDelete from '~icons/fluent/delete-24-regular';
	import IconEdit from '~icons/fluent/edit-24-regular';
	import IconInfo from '~icons/fluent/info-24-regular';
	import IconWarning from '~icons/fluent/warning-24-filled';
	import IconShoppingBag from '~icons/fluent/shopping-bag-24-filled';
	import IconFire from '~icons/fluent/fire-24-filled';
	import { formatTime } from '#lib/util.js';
	import DateField from '#lib/components/ui/DateField.svelte';

	interface Props {
		// User status
		isUser: boolean;
		isCharity?: boolean;
		isOwner: boolean;

		// Offer data
		offer: {
			id: string;
			isActive: boolean;
			pickupTimeFrom: string;
			pickupTimeUntil: string;
		};

		// Reservation status
		userReservation?: {
			id: string;
		} | null;
		isReserved: boolean;

		// Availability data
		availability?: {
			total: number;
			reserved: number;
			available: number;
		};

		// Waiting list for a sold-out offer: whether this account is on it.
		waitlist?: { joined: boolean; count: number };

		// Date selection for recurring offers
		isRecurring: boolean;
		pickupDate: string;
		minDate: string;
		maxDate: string;
		onPickupDateChange: (date: string) => void;

		// Event handlers

		onDelete: () => void;
	}

	let {
		isUser,
		isCharity = false,
		isOwner,
		offer,
		userReservation = null,
		isReserved,
		availability,
		waitlist = { joined: false, count: 0 },
		isRecurring,
		pickupDate,
		minDate,
		maxDate,
		onPickupDateChange,

		onDelete
	}: Props = $props();

	const showUrgency = $derived(
		availability && availability.available > 0 && availability.available <= 3 && !userReservation
	);

	const getUrgencyMessage = (available: number) => {
		if (available === 1) return 'Only 1 left!';
		return `Only ${available} left!`;
	};
</script>

{#snippet waitlistForm()}
	<form
		method="POST"
		action={waitlist.joined ? '?/leaveWaitlist' : '?/joinWaitlist'}
		use:enhance
		class="mt-3"
	>
		<button class="btn w-full gap-2 {waitlist.joined ? 'btn-outline' : 'btn-primary'} btn-sm">
			<IconBell class="size-4" />
			{waitlist.joined ? 'On the waiting list - leave it' : 'Notify me when a bag frees up'}
		</button>
		<p class="mt-1 text-center text-xs text-base-content/60">
			{waitlist.count > 0 ? `${waitlist.count} waiting` : 'Be the first to hear'} · one ping when a bag
			returns
		</p>
	</form>
{/snippet}

{#if userReservation}
	<!-- User's Own Reservation - Success Green -->
	<div
		class="rounded-2xl border-2 border-success bg-linear-to-br from-success/20 via-success/10 to-success/5 p-4"
	>
		<div class="flex items-center gap-4">
			<div class="rounded-xl bg-success p-3">
				<IconCheckmark class="size-10 text-success-content" />
			</div>

			<div class="flex-1">
				<h3 class="text-2xl font-bold text-success">You've Reserved This Surprise Bag!</h3>
				<a
					href={resolve('/(dock)/reservations/[id]', { id: userReservation.id })}
					class="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-success hover:underline"
				>
					View your reservation details
					<IconArrowRight class="size-4" />
				</a>
			</div>
		</div>
	</div>
{:else if isUser && offer.isActive}
	{#if availability && availability.available === 0}
		<!-- Fully Reserved - Neutral Gray -->
		<div class="rounded-2xl bg-linear-to-br from-base-200 to-base-100 p-4">
			<div class="flex items-center gap-4">
				<div class="rounded-xl bg-base-200 p-3">
					<IconLock class="size-10 text-base-content/70" />
				</div>

				<div class="flex-1">
					<h3 class="text-2xl font-bold text-base-content">Currently Reserved</h3>
					<p class="mt-2 text-sm font-medium text-base-content/70">
						All surprise bags are reserved. Check back later!
					</p>
					{@render waitlistForm()}
				</div>
			</div>
		</div>
	{:else}
		<!-- Available to Reserve - Vibrant Primary Blue/Purple -->
		<div
			class="rounded-2xl border-2 border-primary bg-linear-to-br from-primary/20 via-primary/10 to-primary/5 p-4"
		>
			<!-- Urgency Warning Banner -->
			{#if showUrgency && availability}
				<div
					class="mb-4 flex items-center gap-3 rounded-xl border-2 border-warning bg-linear-to-r from-warning/20 to-warning/10 p-3 shadow-sm"
				>
					<div class="rounded-lg bg-warning p-2">
						<IconFire class="size-6 animate-pulse text-warning-content" />
					</div>
					<div class="flex-1">
						<p class="text-base font-bold text-warning">
							{getUrgencyMessage(availability.available)}
						</p>
						<p class="text-xs font-medium text-warning/80">Hurry before it's gone!</p>
					</div>
				</div>
			{/if}

			<div class="mb-5 space-y-4">
				<!-- Pickup Time -->
				<div class="flex items-center gap-3">
					<div class="rounded-lg bg-linear-to-br from-primary/30 to-primary/20 p-2.5">
						<IconClock class="size-6 text-primary" />
					</div>
					<div>
						<div class="text-xs font-bold tracking-wider text-primary uppercase">Pickup Time</div>
						<p class="text-lg font-bold text-base-content">
							{#if isRecurring}
								{formatTime(offer.pickupTimeFrom)} - {formatTime(offer.pickupTimeUntil)}
							{:else}
								Today, {formatTime(offer.pickupTimeFrom)} - {formatTime(offer.pickupTimeUntil)}
							{/if}
						</p>
					</div>
				</div>

				<!-- Date Selection for Recurring Offers -->
				{#if isRecurring}
					<div class="flex items-center gap-3">
						<div class="rounded-lg bg-linear-to-br from-secondary/30 to-secondary/20 p-2.5">
							<IconCalendar class="size-6 text-secondary" />
						</div>
						<div class="flex-1">
							<DateField
								id="pickupDate"
								label="Pickup date"
								value={pickupDate}
								min={minDate}
								max={maxDate || undefined}
								onchange={onPickupDateChange}
								hint={maxDate ? `This offer is recurring until ${formatDate(maxDate)}.` : undefined}
							/>
						</div>
					</div>
				{/if}
			</div>

			<a
				class="btn w-full transition-all btn-primary"
				href={resolve(`/(dock)/offers/[id]/payment?pickupDate=${pickupDate}`, { id: offer.id })}
			>
				<IconShoppingBag class="size-5" />
				Buy this surprise bag
			</a>
		</div>
	{/if}
{:else if isCharity && offer.isActive}
	{#if availability && availability.available === 0}
		<!-- Fully Reserved - Neutral Gray -->
		<div class="rounded-2xl bg-linear-to-br from-base-200 to-base-100 p-4">
			<div class="flex items-center gap-4">
				<div class="rounded-xl bg-base-200 p-3">
					<IconLock class="size-10 text-base-content/70" />
				</div>
				<div class="flex-1">
					<h3 class="text-2xl font-bold text-base-content">Currently Reserved</h3>
					<p class="mt-2 text-sm font-medium text-base-content/70">
						All bags are reserved. Check back later!
					</p>
					{@render waitlistForm()}
				</div>
			</div>
		</div>
	{:else}
		<!-- Available to Reserve for free (charity donation pickup) -->
		<div
			class="rounded-2xl border-2 border-primary bg-linear-to-br from-primary/20 via-primary/10 to-primary/5 p-4"
		>
			<div class="mb-5 space-y-4">
				<!-- Pickup Time -->
				<div class="flex items-center gap-3">
					<div class="rounded-lg bg-linear-to-br from-primary/30 to-primary/20 p-2.5">
						<IconClock class="size-6 text-primary" />
					</div>
					<div>
						<div class="text-xs font-bold tracking-wider text-primary uppercase">Pickup Time</div>
						<p class="text-lg font-bold text-base-content">
							{#if isRecurring}
								{formatTime(offer.pickupTimeFrom)} - {formatTime(offer.pickupTimeUntil)}
							{:else}
								Today, {formatTime(offer.pickupTimeFrom)} - {formatTime(offer.pickupTimeUntil)}
							{/if}
						</p>
					</div>
				</div>

				<!-- Date Selection for Recurring Offers -->
				{#if isRecurring}
					<div class="flex items-center gap-3">
						<div class="rounded-lg bg-linear-to-br from-secondary/30 to-secondary/20 p-2.5">
							<IconCalendar class="size-6 text-secondary" />
						</div>
						<div class="flex-1">
							<DateField
								id="charityPickupDate"
								label="Pickup date"
								value={pickupDate}
								min={minDate}
								max={maxDate || undefined}
								onchange={onPickupDateChange}
								hint={maxDate ? `This offer is recurring until ${formatDate(maxDate)}.` : undefined}
							/>
						</div>
					</div>
				{/if}
			</div>

			<form method="POST" action="?/reservePickup">
				<input type="hidden" name="pickupDate" value={pickupDate} />
				<button type="submit" class="btn w-full transition-all btn-primary">
					<IconShoppingBag class="size-5" />
					Reserve for free pickup
				</button>
			</form>
		</div>
	{/if}
{:else if isOwner}
	<!-- Owner Controls - Info Blue or Error Red -->
	{#if isReserved}
		<div
			class="rounded-2xl border-2 border-info bg-linear-to-br from-info/20 via-info/10 to-info/5 p-4"
		>
			<div
				class="flex items-center gap-3 rounded-xl border-2 border-info/40 bg-linear-to-br from-info/20 to-info/10 p-4"
			>
				<div class="rounded-lg bg-info p-2.5">
					<IconInfo class="size-6 text-info-content" />
				</div>
				<div>
					<span class="font-bold text-info">All bags reserved</span>
					{#if availability}
						<p class="text-sm text-info/80">
							{availability.reserved} of {availability.total} reserved
						</p>
					{/if}
				</div>
			</div>
		</div>
	{:else}
		<div
			class="rounded-2xl border-2 border-error/50 bg-linear-to-br from-error/10 via-error/5 to-base-100 p-4"
		>
			<!-- Availability Info for Owner -->
			{#if availability}
				<div class="mb-4 rounded-xl border border-base-300 bg-base-100 p-3">
					<div class="flex items-center justify-between">
						<span class="text-sm font-medium text-base-content/70">Availability</span>
						<span class="text-base font-bold">
							{availability.available} of {availability.total} available
						</span>
					</div>
				</div>
			{/if}

			<a
				href={resolve('/(dock)/offers/[id]/edit', { id: offer.id })}
				class="mb-2 btn w-full btn-outline btn-primary"
			>
				<IconEdit class="size-5" />
				Edit Offer
			</a>
			<button type="button" class="btn w-full transition-all btn-error" onclick={onDelete}>
				<IconDelete class="size-5" />
				Delete Offer
			</button>
		</div>
	{/if}
{:else if !offer.isActive}
	<!-- Inactive Offer - Warning Orange/Yellow -->
	<div
		class="rounded-2xl border-2 border-warning bg-linear-to-br from-warning/20 via-warning/10 to-warning/5 p-4"
	>
		<div class="flex items-center gap-4">
			<div class="rounded-xl bg-warning p-3">
				<IconWarning class="size-10 text-warning-content" />
			</div>
			<p class="text-xl font-bold text-warning">This offer is currently inactive</p>
		</div>
	</div>
{/if}
