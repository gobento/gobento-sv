<!-- Weekly opening hours editor: seven toggles with a time window each. -->
<script lang="ts">
	import {
		WEEKDAY_KEYS,
		WEEKDAY_LABELS,
		parseOpeningHours,
		serializeOpeningHours,
		type DayHours,
		type OpeningHours,
		type WeekdayKey
	} from '#lib/openingHours.js';
	import IconClock from '~icons/fluent/clock-24-regular';
	import { untrack } from 'svelte';

	interface Props {
		/** Stored JSON, when editing an existing location. */
		value?: string | null;
		error?: string | null;
	}
	let { value = null, error = null }: Props = $props();

	// The stored value is only the starting point; the editor owns it afterwards.
	let hours = $state<OpeningHours>(untrack(() => parseOpeningHours(value)));

	function toggle(key: WeekdayKey, on: boolean) {
		const next = { ...hours };
		if (on) next[key] = { open: '09:00', close: '18:00' };
		else delete next[key];
		hours = next;
	}

	function setTime(key: WeekdayKey, field: keyof DayHours, time: string) {
		const day = hours[key];
		if (!day) return;
		hours = { ...hours, [key]: { ...day, [field]: time } };
	}

	// The form submits one JSON field; the time inputs are just the editor.
	const serialized = $derived(serializeOpeningHours(hours) ?? '');
	const openDays = $derived(WEEKDAY_KEYS.filter((key) => hours[key]).length);
</script>

<div>
	<div class="mb-2 flex items-center justify-between gap-2">
		<span class="flex items-center gap-2 text-sm font-bold">
			<IconClock class="size-4 text-base-content/50" />
			Opening hours
		</span>
		<span class="text-xs text-base-content/50">
			{openDays === 0 ? 'Optional' : `${openDays} ${openDays === 1 ? 'day' : 'days'} open`}
		</span>
	</div>

	<input type="hidden" name="openingHours" value={serialized} />

	<div class="space-y-1.5 rounded-2xl border border-base-300 bg-base-100 p-3">
		{#each WEEKDAY_KEYS as key (key)}
			{@const day = hours[key]}
			<div class="flex min-h-9 flex-wrap items-center gap-2">
				<label
					class="flex w-24 shrink-0 cursor-pointer items-center gap-2 text-sm font-semibold sm:w-28"
				>
					<input
						type="checkbox"
						class="toggle toggle-sm toggle-primary"
						checked={!!day}
						onchange={(event) => toggle(key, event.currentTarget.checked)}
						aria-label="{WEEKDAY_LABELS[key]} open"
					/>
					{WEEKDAY_LABELS[key].slice(0, 3)}
				</label>
				{#if day}
					<input
						type="time"
						class="input min-w-0 flex-1 input-sm"
						value={day.open}
						onchange={(event) => setTime(key, 'open', event.currentTarget.value)}
						aria-label="{WEEKDAY_LABELS[key]} opens"
					/>
					<span class="text-base-content/50" aria-hidden="true">–</span>
					<input
						type="time"
						class="input min-w-0 flex-1 input-sm"
						value={day.close}
						onchange={(event) => setTime(key, 'close', event.currentTarget.value)}
						aria-label="{WEEKDAY_LABELS[key]} closes"
					/>
				{:else}
					<span class="text-sm text-base-content/45">Closed</span>
				{/if}
			</div>
		{/each}
	</div>
	{#if error}
		<p class="mt-1.5 text-xs font-semibold text-error" role="alert">{error}</p>
	{:else}
		<p class="mt-1.5 text-xs text-base-content/60">
			Shown on your location page, with an "open now" badge. A closing time before the opening time
			means the window runs past midnight.
		</p>
	{/if}
</div>
