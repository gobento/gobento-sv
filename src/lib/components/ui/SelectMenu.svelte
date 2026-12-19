<!-- src/lib/components/ui/SelectMenu.svelte -->
<!-- A dropdown for filters and other non-form choices, built on the Popover API
     (light dismiss, Escape and the top layer come from the browser) and CSS
     anchor positioning (the menu stays attached to its button). Form fields
     that submit a value keep using <select>. -->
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

	let menu = $state<HTMLUListElement | null>(null);
	let open = $state(false);
	const current = $derived(options.find((option) => option.value === value) ?? null);
	const menuId = $derived(`${id}-options`);

	function choose(option: Option) {
		menu?.hidePopover();
		if (option.disabled || option.value === value) return;
		value = option.value;
		onchange?.(option.value);
	}
</script>

{#snippet control()}
	<!-- anchor-scope keeps --menu local, so several SelectMenus can share a page. -->
	<div class="relative w-full [anchor-scope:--menu]">
		<button
			{id}
			type="button"
			class="btn w-full justify-between font-semibold [anchor-name:--menu]"
			aria-haspopup="listbox"
			aria-expanded={open}
			aria-controls={menuId}
			popovertarget={menuId}
			{disabled}
		>
			<span class="truncate {current ? '' : 'text-base-content/50'}">
				{current?.label ?? placeholder}
			</span>
			<IconChevron
				class="size-4 shrink-0 opacity-60 transition-transform {open ? 'rotate-180' : ''}"
			/>
		</button>

		<ul
			bind:this={menu}
			id={menuId}
			popover
			role="listbox"
			aria-label={label}
			ontoggle={(event) => (open = event.newState === 'open')}
			class="menu mt-1 hidden max-h-72 w-max max-w-[min(20rem,calc(100vw-2rem))] flex-nowrap overflow-y-auto rounded-box border border-base-300 bg-base-100 p-1 shadow-xl open:flex [min-width:anchor-size(width)] [position-anchor:--menu] [position-area:block-end_span-inline-start]"
		>
			{#each options as option (option.value)}
				<li>
					<button
						type="button"
						role="option"
						class="flex items-center gap-2"
						class:menu-active={option.value === value}
						disabled={option.disabled}
						aria-selected={option.value === value}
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
