<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import IconTag from '~icons/fluent/tag-24-regular';
	import IconCheck from '~icons/fluent/checkmark-24-regular';
	import IconMoney from '~icons/fluent/money-24-regular';
	import IconBag from '~icons/fluent/shopping-bag-24-regular';
	import IconLocation from '~icons/fluent/location-24-regular';
	import IconTimer from '~icons/fluent/timer-24-regular';
	import IconCalendar from '~icons/fluent/calendar-24-regular';
	import IconInfo from '~icons/fluent/info-24-regular';
	import IconArrowLeft from '~icons/fluent/arrow-left-24-regular';

	import { PUBLIC_PAYMENT_FEE } from '$app/env/public';
	import BaseLayout from '#lib/components/layout/BaseLayout.svelte';
	import FormField from '#lib/components/ui/FormField.svelte';
	import DateField from '#lib/components/ui/DateField.svelte';
	import FileUpload from '#lib/components/ui/FileUpload.svelte';
	import { untrack } from 'svelte';

	let { data, form } = $props();

	let isSubmitting = $state(false);
	let imageFile = $state<File | null>(null);

	// The form starts from the loaded offer and is then the watcher's to edit:
	// untrack keeps each initial read a one-time capture, not a live binding.
	let name = $state(untrack(() => data.offer.name));
	let description = $state(untrack(() => data.offer.description));
	let originalValue = $state(untrack(() => String(data.offer.originalValue)));
	let price = $state(untrack(() => String(data.offer.price)));
	let quantity = $state(untrack(() => String(data.offer.quantity)));
	let locationId = $state(untrack(() => data.offer.locationId ?? ''));
	let isRecurring = $state(untrack(() => data.offer.isRecurring));
	let isActive = $state(untrack(() => data.offer.isActive));
	let pickupTimeFrom = $state(untrack(() => data.offer.pickupTimeFrom));
	let pickupTimeUntil = $state(untrack(() => data.offer.pickupTimeUntil));
	let validUntil = $state(untrack(() => data.offer.validUntil));

	const currency = untrack(() => data.offer.currency);
	const paymentFee = parseFloat(PUBLIC_PAYMENT_FEE || '0');

	const buyerTotal = $derived.by(() => {
		const priceNum = parseFloat(price);
		if (isNaN(priceNum) || priceNum <= 0) return null;
		return (priceNum + paymentFee).toFixed(2);
	});

	const savingsPercentage = $derived.by(() => {
		const orig = parseFloat(originalValue);
		const disc = parseFloat(price);
		if (isNaN(orig) || isNaN(disc) || orig <= 0 || disc <= 0) return null;
		return Math.round(((orig - disc) / orig) * 100);
	});

	// Only validation failures name the field they belong to.
	const errorField = $derived(form && 'field' in form ? form.field : null);
</script>

<BaseLayout
	title="Edit Offer"
	description="Update the details, price, availability and pickup window of your offer"
	icon={IconTag}
	width="narrow"
>
	<form
		method="POST"
		enctype="multipart/form-data"
		use:enhance={() => {
			isSubmitting = true;
			return async ({ update }) => {
				await update();
				isSubmitting = false;
			};
		}}
		class="space-y-6 pb-28"
	>
		<!-- Photo -->
		<div class="surface card">
			<div class="card-body gap-4">
				<div>
					<h2 class="text-base font-semibold">Offer photo</h2>
					<p class="text-sm text-base-content/60">
						Keep the current photo or replace it with a new one.
					</p>
				</div>
				<FileUpload
					name="offerImage"
					id="offerImage"
					label="Replace the offer photo"
					bind:file={imageFile}
					currentUrl={data.imageUrl}
					error={errorField === 'offerImage' ? (form?.message ?? 'Check the image.') : null}
					disabled={isSubmitting}
				/>
			</div>
		</div>

		<!-- Basics -->
		<div class="surface card">
			<div class="card-body gap-6">
				<div class="flex items-start gap-3">
					<div
						class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
					>
						<IconTag class="size-5" />
					</div>
					<div class="flex-1">
						<h2 class="text-base font-semibold">Basic information</h2>
						<p class="text-sm text-base-content/60">Name and describe your offer</p>
					</div>
				</div>

				<FormField
					label="Offer name"
					for="name"
					required
					error={errorField === 'name' ? form?.message : null}
				>
					<input
						id="name"
						name="name"
						type="text"
						bind:value={name}
						class="input-bordered input w-full"
						class:input-error={errorField === 'name'}
						required
					/>
				</FormField>

				<FormField
					label="Description"
					for="description"
					required
					hint="{description.length} characters"
					error={errorField === 'description' ? form?.message : null}
				>
					<textarea
						id="description"
						name="description"
						bind:value={description}
						class="textarea-bordered textarea min-h-28 w-full resize-none field-sizing-content"
						class:textarea-error={errorField === 'description'}
						required></textarea>
				</FormField>
			</div>
		</div>

		<!-- Pricing -->
		<div class="surface card">
			<div class="card-body gap-6">
				<div class="flex items-start gap-3">
					<div
						class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
					>
						<IconMoney class="size-5" />
					</div>
					<div class="flex-1">
						<h2 class="text-base font-semibold">Pricing</h2>
						<p class="text-sm text-base-content/60">Set the value and your discounted price</p>
					</div>
				</div>

				<div class="grid gap-4 md:grid-cols-2">
					<FormField
						label="Value of goods"
						for="originalValue"
						required
						error={errorField === 'originalValue' ? form?.message : null}
					>
						<label class="input-bordered input flex w-full items-center gap-2">
							<span class="text-sm text-base-content/50">{currency}</span>
							<input
								id="originalValue"
								name="originalValue"
								type="number"
								bind:value={originalValue}
								class="grow"
								step="0.01"
								min="0.01"
								required
							/>
						</label>
					</FormField>

					<FormField
						label="Your price"
						for="price"
						required
						error={errorField === 'price' ? form?.message : null}
					>
						<label class="input-bordered input flex w-full items-center gap-2">
							<span class="text-sm text-base-content/50">{currency}</span>
							<input
								id="price"
								name="price"
								type="number"
								bind:value={price}
								class="grow"
								step="0.01"
								min="0.01"
								required
							/>
						</label>
					</FormField>
				</div>

				{#if buyerTotal}
					<div class="rounded-2xl border border-info/20 bg-info/5 p-4 text-sm">
						<p class="font-semibold">Customer will pay {buyerTotal} {currency}</p>
						<p class="mt-1 text-base-content/70">
							A {paymentFee.toFixed(2)}
							{currency} platform fee is added at checkout to cover transaction costs.
						</p>
					</div>
				{/if}

				{#if savingsPercentage}
					<div
						class="flex items-center justify-between rounded-2xl bg-primary p-4 text-primary-content"
					>
						<div>
							<p class="text-sm font-medium text-primary-content/70">Customer savings</p>
							<p class="text-xs text-primary-content/60">Off the original value</p>
						</div>
						<p class="text-3xl font-bold">{savingsPercentage}%</p>
					</div>
				{/if}
			</div>
		</div>

		<!-- Availability -->
		<div class="surface card">
			<div class="card-body gap-6">
				<div class="flex items-start gap-3">
					<div
						class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
					>
						<IconBag class="size-5" />
					</div>
					<div class="flex-1">
						<h2 class="text-base font-semibold">Availability</h2>
						<p class="text-sm text-base-content/60">How many and where customers can pick up</p>
					</div>
				</div>

				<FormField
					label="Quantity available"
					for="quantity"
					required
					hint={data.reservedCount > 0
						? `${data.reservedCount} already reserved - cannot go below that`
						: 'How many units are available?'}
					error={errorField === 'quantity' ? form?.message : null}
				>
					<input
						id="quantity"
						name="quantity"
						type="number"
						bind:value={quantity}
						class="input-bordered input w-full"
						class:input-error={errorField === 'quantity'}
						min={Math.max(1, data.reservedCount)}
						required
					/>
				</FormField>

				<FormField
					label="Location"
					for="locationId"
					optional
					error={errorField === 'locationId' ? form?.message : null}
				>
					<div class="flex items-center gap-2">
						<IconLocation class="size-4 shrink-0 text-base-content/50" />
						<select
							id="locationId"
							name="locationId"
							bind:value={locationId}
							class="select-bordered select w-full"
						>
							<option value="">All locations</option>
							{#each data.locations as location (location.id)}
								<option value={location.id}>
									{location.name} - {location.city}, {location.province}
								</option>
							{/each}
						</select>
					</div>
				</FormField>

				<label
					class="flex cursor-pointer items-start gap-4 rounded-2xl border-2 border-base-300 p-4"
				>
					<input
						type="checkbox"
						name="isActive"
						bind:checked={isActive}
						class="checkbox mt-0.5 checkbox-primary"
					/>
					<div>
						<span class="font-semibold">Offer is active</span>
						<p class="text-sm text-base-content/60">
							Paused offers stay here but are hidden from customers and the map.
						</p>
					</div>
				</label>

				{#if data.waitlistCount > 0}
					<div class="rounded-2xl border border-info/20 bg-info/5 p-3 text-sm">
						<strong>{data.waitlistCount}</strong>
						{data.waitlistCount === 1 ? 'person is' : 'people are'} waiting for this offer to free up.
						Raising the quantity or reactivating it pings them once.
					</div>
				{/if}
			</div>
		</div>

		<!-- Pickup & schedule -->
		<div class="surface card">
			<div class="card-body gap-6">
				<div class="flex items-start gap-3">
					<div
						class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
					>
						<IconTimer class="size-5" />
					</div>
					<div class="flex-1">
						<h2 class="text-base font-semibold">Pickup &amp; schedule</h2>
						<p class="text-sm text-base-content/60">Minimum 30-minute pickup window</p>
					</div>
				</div>

				<div class="grid gap-4 md:grid-cols-2">
					<FormField
						label="Pickup from"
						for="pickupTimeFrom"
						required
						error={errorField === 'pickupTimeFrom' ? form?.message : null}
					>
						<input
							id="pickupTimeFrom"
							name="pickupTimeFrom"
							type="time"
							bind:value={pickupTimeFrom}
							class="input-bordered input w-full"
							class:input-error={errorField === 'pickupTimeFrom'}
							required
						/>
					</FormField>
					<FormField
						label="Pickup until"
						for="pickupTimeUntil"
						required
						error={errorField === 'pickupTimeUntil' ? form?.message : null}
					>
						<input
							id="pickupTimeUntil"
							name="pickupTimeUntil"
							type="time"
							bind:value={pickupTimeUntil}
							class="input-bordered input w-full"
							class:input-error={errorField === 'pickupTimeUntil'}
							required
						/>
					</FormField>
				</div>

				<label
					class="flex cursor-pointer items-start gap-4 rounded-2xl border-2 p-4 transition-all duration-200 {isRecurring
						? 'border-primary bg-primary/5'
						: 'border-base-300'}"
				>
					<input
						type="checkbox"
						name="isRecurring"
						bind:checked={isRecurring}
						class="checkbox mt-0.5 shrink-0 checkbox-primary"
					/>
					<div>
						<span class="font-semibold">Recurring daily offer</span>
						<p class="text-sm text-base-content/60">
							Repeats every day with the same pickup times until it expires.
						</p>
					</div>
				</label>

				{#if isRecurring}
					<div class="flex items-start gap-1">
						<IconCalendar class="mt-1 size-5 shrink-0 text-base-content/50" />
						<DateField
							id="validUntil"
							name="validUntil"
							label="Valid until"
							bind:value={validUntil}
							error={errorField === 'validUntil' ? 'Pick a valid date.' : null}
							hint="Leave empty to default to tomorrow"
							class="flex-1"
						/>
					</div>
				{/if}
			</div>
		</div>

		{#if form?.message}
			<div class="alert alert-error shadow-sm">
				<IconInfo class="size-5 shrink-0" />
				<span class="text-sm">{form.message}</span>
			</div>
		{/if}

		<!-- Sticky action bar -->
		<div
			class="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 border-t border-base-300 bg-base-100/95 p-4 backdrop-blur md:bottom-0 md:ps-60"
		>
			<div class="mx-auto flex max-w-2xl gap-3">
				<a
					href={resolve('/(dock)/offers')}
					class="btn flex-1 btn-ghost"
					class:btn-disabled={isSubmitting}
				>
					<IconArrowLeft class="size-4" />
					Cancel
				</a>
				<button type="submit" class="btn flex-[2] gap-2 btn-primary" disabled={isSubmitting}>
					{#if isSubmitting}
						<span class="loading loading-sm loading-spinner"></span>
						Saving...
					{:else}
						<IconCheck class="size-5" />
						Save changes
					{/if}
				</button>
			</div>
		</div>
	</form>
</BaseLayout>
