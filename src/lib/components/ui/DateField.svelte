<!-- src/lib/components/ui/DateField.svelte -->
<script lang="ts">
	import { monthGrid, monthLabel, parseISODate, shiftMonth, todayISO } from '#lib/calendar.js';
	import FormField from './FormField.svelte';
	import IconCalendar from '~icons/fluent/calendar-24-regular';
	import IconChevronLeft from '~icons/fluent/chevron-left-24-regular';
	import IconChevronRight from '~icons/fluent/chevron-right-24-regular';

	interface Props {
		id?: string;
		name?: string;
		label: string;
		/** ISO date, YYYY-MM-DD. */
		value?: string;
		min?: string;
		max?: string;
		required?: boolean;
		disabled?: boolean;
		hint?: string;
		error?: string | null;
		/** Extra classes for the wrapping form control. */
		class?: string;
		onchange?: (value: string) => void;
	}

	const fallbackId = $props.id();
	let {
		id = fallbackId,
		name,
		label,
		value = $bindable(''),
		min,
		max,
		required = false,
		disabled = false,
		hint,
		error = null,
		class: className = '',
		onchange
	}: Props = $props();

	let open = $state(false);
	let root = $state<HTMLDivElement | null>(null);
	const today = todayISO();
	let view = $state({ year: 0, month: 1 });

	// Follow the selected value (or today) whenever the picker opens.
	$effect(() => {
		if (!open) return;
		const date = parseISODate(value);
		const now = parseISODate(today)!;
		view = date ? { year: date.year, month: date.month } : { year: now.year, month: now.month };
	});

	// A native <details> stays open when clicking elsewhere; close it like a menu.
	$effect(() => {
		if (!open) return;
		const onPointer = (event: PointerEvent) => {
			if (root && !root.contains(event.target as Node)) open = false;
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') open = false;
		};
		document.addEventListener('pointerdown', onPointer);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('pointerdown', onPointer);
			document.removeEventListener('keydown', onKey);
		};
	});

	const days = $derived(monthGrid(view.year, view.month));
	const heading = $derived(monthLabel(view.year, view.month));
	const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

	function shift(delta: number) {
		view = shiftMonth(view.year, view.month, delta);
	}

	function isDisabled(date: string): boolean {
		return Boolean((min && date < min) || (max && date > max));
	}

	function pick(date: string) {
		value = date;
		open = false;
		onchange?.(date);
	}
</script>

<div bind:this={root} class={className}>
	<FormField {label} for={id} {required} optional={!required} {hint} {error}>
		<div class="join w-full">
			<input
				{id}
				{name}
				type="date"
				{min}
				{max}
				{required}
				{disabled}
				bind:value
				onchange={(event) => onchange?.(event.currentTarget.value)}
				class="input join-item w-full"
				class:input-error={Boolean(error)}
				aria-invalid={error ? 'true' : undefined}
			/>

			<details
				class="dropdown dropdown-end join-item"
				bind:open
				ontoggle={(event) => {
					const details = event.currentTarget as HTMLDetailsElement;
					// aria-disabled alone does not stop <details> from opening.
					if (disabled) {
						details.open = false;
					} else if (details.open) {
						details.querySelector<HTMLElement>('[role="dialog"]')?.focus();
					}
				}}
			>
				<summary
					class="btn btn-square"
					aria-label="Pick a date from the calendar"
					aria-disabled={disabled}
					class:btn-disabled={disabled}
				>
					<IconCalendar class="size-5" />
				</summary>

				<div
					class="dropdown-content calendar z-[60] mt-2 w-72 rounded-box border border-base-300 bg-base-100 p-3 shadow-xl"
					role="dialog"
					aria-label="Choose a date"
					tabindex="-1"
				>
					<div class="mb-2 flex items-center justify-between gap-1">
						<button
							type="button"
							class="btn btn-circle btn-ghost btn-sm"
							aria-label="Previous month"
							onclick={() => shift(-1)}
						>
							<IconChevronLeft class="size-5 rtl:rotate-180" />
						</button>
						<span class="text-sm font-bold" aria-live="polite">{heading}</span>
						<button
							type="button"
							class="btn btn-circle btn-ghost btn-sm"
							aria-label="Next month"
							onclick={() => shift(1)}
						>
							<IconChevronRight class="size-5 rtl:rotate-180" />
						</button>
					</div>

					<div class="mb-1 grid grid-cols-7 gap-1 text-center">
						{#each weekdays as weekday (weekday)}
							<span class="text-[11px] font-bold text-base-content/50">{weekday}</span>
						{/each}
					</div>

					<div class="grid grid-cols-7 gap-1">
						{#each days as cell (cell.date)}
							<button
								type="button"
								class="btn h-11 w-full font-semibold btn-sm {cell.date === value
									? 'btn-primary'
									: 'btn-ghost'} {!cell.inMonth ? 'text-base-content/35' : ''} {cell.date ===
									today && cell.date !== value
									? 'ring-2 ring-primary/40'
									: ''}"
								disabled={isDisabled(cell.date)}
								aria-pressed={cell.date === value}
								aria-label={cell.date + (cell.inMonth ? '' : ' (outside month)')}
								onclick={() => pick(cell.date)}
							>
								{cell.day}
							</button>
						{/each}
					</div>

					<div class="mt-2 flex items-center justify-between border-t border-base-300/70 pt-2">
						<button
							type="button"
							class="btn btn-ghost btn-xs"
							disabled={isDisabled(today)}
							onclick={() => pick(today)}
						>
							Today
						</button>
						<button type="button" class="btn btn-ghost btn-xs" onclick={() => pick('')}>
							Clear
						</button>
					</div>
				</div>
			</details>
		</div>
	</FormField>
</div>

<style>
	/* The native picker indicator would sit next to our own calendar button. */
	input[type='date']::-webkit-calendar-picker-indicator {
		display: none;
	}
</style>
