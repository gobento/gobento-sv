<!-- src/lib/components/ui/FormField.svelte -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconAlert from '~icons/fluent/error-circle-24-regular';

	interface Props {
		label: string;
		/** id of the control this label points at. */
		for?: string;
		required?: boolean;
		optional?: boolean;
		/** Helper text below the control; hidden while an error is shown. */
		hint?: string;
		error?: string | null;
		class?: string;
		children: Snippet;
	}

	let {
		label,
		for: forId,
		required = false,
		optional = false,
		hint,
		error = null,
		class: className = '',
		children
	}: Props = $props();

	let container = $state<HTMLDivElement | null>(null);

	// Associate the error with the control (aria-invalid + aria-describedby), so
	// screen readers still announce it when focus returns to the field later.
	// role="alert" already covers the moment the error appears.
	$effect(() => {
		const control =
			forId && container ? container.querySelector<HTMLElement>(`#${CSS.escape(forId)}`) : null;
		if (!control || !error) return;
		const previousInvalid = control.getAttribute('aria-invalid');
		const previousDescribedBy = control.getAttribute('aria-describedby');
		const ids = new Set((previousDescribedBy ?? '').split(/\s+/).filter(Boolean));
		ids.add(`${forId}-error`);
		control.setAttribute('aria-invalid', 'true');
		control.setAttribute('aria-describedby', [...ids].join(' '));
		return () => {
			if (previousInvalid === null) control.removeAttribute('aria-invalid');
			else control.setAttribute('aria-invalid', previousInvalid);
			if (previousDescribedBy === null) control.removeAttribute('aria-describedby');
			else control.setAttribute('aria-describedby', previousDescribedBy);
		};
	});
</script>

<div class="form-control {className}" bind:this={container}>
	<label for={forId} class="mb-1.5 flex items-center justify-between gap-2">
		<span class="text-sm font-bold">{label}</span>
		{#if required}
			<span class="text-xs font-semibold text-error" aria-hidden="true">Required</span>
		{:else if optional}
			<span class="text-xs text-base-content/50">Optional</span>
		{/if}
	</label>

	{@render children()}

	{#if error}
		<span
			id={forId ? `${forId}-error` : undefined}
			class="mt-1.5 flex animate-rise-in items-center gap-1 text-xs font-semibold text-error"
			role="alert"
		>
			<IconAlert class="size-3.5 shrink-0" />
			{error}
		</span>
	{:else if hint}
		<span class="mt-1.5 text-xs text-base-content/60">{hint}</span>
	{/if}
</div>
