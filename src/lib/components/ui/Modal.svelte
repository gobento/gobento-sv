<!-- src/lib/components/ui/Modal.svelte -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconDismiss from '~icons/fluent/dismiss-24-regular';
	import IconArrowLeft from '~icons/fluent/arrow-left-24-regular';

	interface Props {
		open: boolean;
		title?: string;
		/** Accessible name when there is no visible title. */
		ariaLabel?: string;
		onBack?: (() => void) | null;
		size?: 'default' | 'small' | 'large';
		/** `bottom` is a sheet on phones and a centred dialog from `sm` up. */
		position?: 'center' | 'bottom';
		/** Set false for flows that must be finished or explicitly cancelled. */
		dismissible?: boolean;
		onclose?: () => void;
		children: Snippet;
	}

	let {
		open = $bindable(false),
		title = '',
		ariaLabel = 'Dialog',
		onBack = null,
		size = 'default',
		position = 'center',
		dismissible = true,
		onclose,
		children
	}: Props = $props();

	const SIZES = { small: 'sm:max-w-sm', default: 'sm:max-w-lg', large: 'sm:max-w-2xl' };

	const titleId = $props.id();
	let dialog = $state<HTMLDialogElement | null>(null);

	function close() {
		open = false;
		onclose?.();
	}

	// Mirror the `open` prop onto the native dialog: showModal() gives the
	// focus trap, the top layer, an inert background and Escape handling.
	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	// Escape: the native `cancel` event; dismissible dialogs then close like
	// before, everything else stays until it is finished or cancelled.
	function onCancel(event: Event) {
		event.preventDefault();
		if (dismissible) close();
	}

	// A click on the backdrop lands on the <dialog> itself; the box covers the rest.
	function onClick(event: MouseEvent) {
		if (event.target === dialog && dismissible) close();
	}

	// Keep the page behind the dialog from scrolling while it is open.
	$effect(() => {
		if (!open) return;
		const overflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		return () => {
			document.documentElement.style.overflow = overflow;
		};
	});
</script>

<dialog
	bind:this={dialog}
	class="modal {position === 'bottom' ? 'modal-bottom sm:modal-middle' : 'modal-middle'}"
	aria-labelledby={title ? titleId : undefined}
	aria-label={title ? undefined : ariaLabel}
	oncancel={onCancel}
	onclick={onClick}
	onclose={() => (open = false)}
>
	<div
		class="modal-box flex max-h-[92dvh] flex-col p-0 {SIZES[size]} {position === 'bottom'
			? 'rounded-t-[1.75rem] rounded-b-none sm:rounded-[1.75rem]'
			: 'rounded-[1.75rem]'}"
	>
		{#if position === 'bottom'}
			<div
				class="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-base-content/15 sm:hidden"
			></div>
		{/if}

		<div class="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-2">
			<div class="flex min-w-0 items-center gap-2">
				{#if onBack}
					<button
						onclick={onBack}
						class="btn min-h-10 min-w-10 btn-circle btn-ghost btn-sm"
						aria-label="Go back"
					>
						<IconArrowLeft class="size-5 rtl:rotate-180" />
					</button>
				{/if}
				{#if title}
					<h2 id={titleId} class="truncate text-lg font-extrabold">{title}</h2>
				{/if}
			</div>
			{#if dismissible}
				<button
					onclick={close}
					class="btn min-h-10 min-w-10 btn-circle btn-ghost btn-sm"
					aria-label="Close"
				>
					<IconDismiss class="size-5" />
				</button>
			{/if}
		</div>

		<div class="overflow-y-auto overscroll-contain px-5 pt-2 safe-bottom">
			{@render children()}
		</div>
	</div>
</dialog>
