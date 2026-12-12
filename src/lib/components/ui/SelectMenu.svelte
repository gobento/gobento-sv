<!-- src/lib/components/ui/SelectMenu.svelte -->
<!-- A dropdown styled with daisyUI's dropdown + menu, for filters and other
     non-form choices. Form fields that submit a value keep using <select>. -->
<script lang="ts">
	import FormField from './FormField.svelte';
	import IconChevron from '~icons/fluent/chevron-down-24-regular';
	import IconCheck from '~icons/fluent/checkmark-24-regular';

	interface Option {
		value: string;
		label: string;
		disabled?: boolean;
	}

	interface Props {
		id?: string;
		label?: string;
		options: Option[];
		value?: string;
		placeholder?: string;
		disabled?: boolean;
		hint?: string;
		error?: string | null;
		class?: string;
		onchange?: (value: string) => void;
	}

	const fallbackId = $props.id();
	let {
		id = fallbackId,
		label,
		options,
		value = $bindable(''),
		placeholder = 'Choose…',
		disabled = false,
		hint,
		error = null,
		class: className = '',
		onchange
	}: Props = $props();

	let open = $state(false);
	let root = $state<HTMLDivElement | null>(null);
	const current = $derived(options.find((option) => option.value === value) ?? null);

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

	function choose(option: Option) {
		if (option.disabled || option.value === value) {
			open = false;
			return;
		}
		value = option.value;
		open = false;
		onchange?.(option.value);
	}
</script>

{#snippet control()}
	<div class="dropdown w-full" bind:this={root}>
		<details bind:open class="w-full">
			<summary
				class="btn w-full justify-between font-semibold"
				class:btn-disabled={disabled}
				aria-disabled={disabled}
			>
				<span class="truncate {current ? '' : 'text-base-content/50'}">
					{current?.label ?? placeholder}
				</span>
				<IconChevron
					class="size-4 shrink-0 opacity-60 transition-transform {open ? 'rotate-180' : ''}"
				/>
			</summary>

			<ul
				class="dropdown-content menu z-[60] mt-1 w-full rounded-box border border-base-300 bg-base-100 p-1 shadow-xl"
				aria-label={label}
			>
				{#each options as option (option.value)}
					<li>
						<button
							type="button"
							class="flex items-center gap-2"
							class:menu-active={option.value === value}
							disabled={option.disabled}
							aria-pressed={option.value === value}
							onclick={() => choose(option)}
						>
							<span class="flex-1 truncate text-start">{option.label}</span>
							{#if option.value === value}
								<IconCheck class="size-4 shrink-0" />
							{/if}
						</button>
					</li>
				{/each}
			</ul>
		</details>
	</div>
{/snippet}

<div class={className}>
	{#if label}
		<FormField {label} for={id} {hint} {error}>
			{@render control()}
		</FormField>
	{:else}
		{@render control()}
	{/if}
</div>
