<!-- src/routes/(dock)/transactions/+page.svelte -->
<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { formatDate, formatDateTime, formatMonthYear } from '#lib/dates.js';
	import BaseLayout from '#lib/components/layout/BaseLayout.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import StatTile from '#lib/components/ui/StatTile.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import { PAYMENT_METHOD, SETTLEMENT_STATUS } from '#lib/statuses.js';
	import IconMoneyHand from '~icons/fluent/money-hand-24-regular';
	import IconCheckmarkCircle from '~icons/fluent/checkmark-circle-24-filled';
	import IconClock from '~icons/fluent/clock-24-regular';
	import IconCalendar from '~icons/fluent/calendar-24-regular';
	import IconChevronDown from '~icons/fluent/chevron-down-24-regular';
	import IconDownload from '~icons/fluent/arrow-download-24-regular';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// todo: make it possible for businesses to download pdf receipts for settlements
	// and the offers bought during the month, so they can hand them to their tax advisor.

	function money(amount: number, currency: string) {
		return `${currency === 'EUR' ? '€' : ''}${amount.toLocaleString('de-DE', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		})}${currency === 'EUR' ? '' : ` ${currency}`}`;
	}

	function monthLabel(month: string, year: number) {
		return formatMonthYear(new Date(year, parseInt(month) - 1));
	}

	const expanded = new SvelteSet<string>();

	type Settlement = (typeof data.settlements)[number];

	/** One CSV cell, quoted only when it needs it. */
	function cell(value: string | number | null | undefined): string {
		const text = value === null || value === undefined ? '' : String(value);
		return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
	}

	function csv(rows: (string | number | null | undefined)[][]): string {
		return rows.map((row) => row.map(cell).join(',')).join('\n');
	}

	function download(name: string, content: string) {
		const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = name;
		link.click();
		URL.revokeObjectURL(url);
	}

	const PAYMENT_HEADER = [
		'month',
		'settlement',
		'payment',
		'method',
		'amount',
		'currency',
		'payment_status',
		'completed_at'
	];

	function paymentRow(settlement: Settlement, payment: Settlement['payments'][number]) {
		return [
			monthLabel(settlement.month, settlement.year),
			settlement.id,
			payment.paymentId,
			payment.paymentMethod,
			payment.businessAmount,
			payment.currency,
			payment.status,
			payment.completedAt ? new Date(payment.completedAt).toISOString() : ''
		];
	}

	function exportSettlement(settlement: Settlement) {
		const label = monthLabel(settlement.month, settlement.year).replace(/[^a-z0-9]+/gi, '-');
		download(
			`settlement-${label}.csv`,
			csv([
				PAYMENT_HEADER,
				...settlement.payments.map((payment) => paymentRow(settlement, payment))
			])
		);
	}

	/** One row per settlement: what was owed, what was paid and when. */
	function exportAll() {
		download(
			'settlements.csv',
			csv([
				[
					'month',
					'settlement',
					'status',
					'iban_amount',
					'iban_currency',
					'iban_payments',
					'iban_paid_at',
					'iban_reference',
					'tether_amount',
					'tether_payments',
					'tether_paid_at',
					'tether_tx',
					'notes'
				],
				...data.settlements.map((settlement) => [
					monthLabel(settlement.month, settlement.year),
					settlement.id,
					settlement.status,
					settlement.ibanTotalAmount,
					settlement.ibanCurrency ?? 'EUR',
					settlement.ibanPaymentCount,
					settlement.ibanPaidAt ? new Date(settlement.ibanPaidAt).toISOString() : '',
					settlement.ibanTransactionRef ?? '',
					settlement.tetherTotalAmount,
					settlement.tetherPaymentCount,
					settlement.tetherPaidAt ? new Date(settlement.tetherPaidAt).toISOString() : '',
					settlement.tetherTxHash ?? '',
					settlement.notes ?? ''
				])
			])
		);
	}

	function toggle(id: string) {
		if (expanded.has(id)) expanded.delete(id);
		else expanded.add(id);
	}
</script>

<BaseLayout
	title="Payments"
	description="Monthly settlements and the payments behind them"
	icon={IconMoneyHand}
>
	{#if data.settlements.length > 0}
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<p class="text-sm text-base-content/60">
				Every settlement and its payments, ready for your tax advisor.
			</p>
			<button class="btn gap-2 btn-outline btn-sm" onclick={exportAll}>
				<IconDownload class="size-4" />
				Export all as CSV
			</button>
		</div>
	{/if}

	<div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
		<StatTile
			index={0}
			label="Pending by bank"
			value={data.summary.totalPendingIban}
			decimals={2}
			prefix="€"
			icon={IconClock}
			tone="warning"
			hint="{data.summary.pendingSettlements} monthly settlements"
		/>
		<StatTile
			index={1}
			label="Pending USDT"
			value={data.summary.totalPendingTether}
			decimals={2}
			icon={IconClock}
			tone="accent"
			hint="Tether payouts"
		/>
		<StatTile
			index={2}
			label="Paid by bank"
			value={data.summary.totalPaidIban}
			decimals={2}
			prefix="€"
			icon={IconCheckmarkCircle}
			tone="success"
			hint="all time"
		/>
		<StatTile
			index={3}
			label="Paid USDT"
			value={data.summary.totalPaidTether}
			decimals={2}
			icon={IconCheckmarkCircle}
			tone="success"
			hint="all time"
		/>
	</div>

	{#if data.settlements.length === 0}
		<EmptyState
			icon={IconCalendar}
			title="No settlements yet"
			description="Settlements are generated monthly once payments are completed."
		/>
	{:else}
		<div class="space-y-4">
			{#each data.settlements as settlement, i (settlement.id)}
				{@const isExpanded = expanded.has(settlement.id)}
				<Card padding="none" class="animate-rise-in stagger" style="--i: {i}">
					<div class="space-y-4 p-5">
						<div class="flex flex-wrap items-center justify-between gap-3">
							<div class="flex items-center gap-3">
								<div
									class="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"
								>
									<IconCalendar class="size-5" />
								</div>
								<div>
									<h2 class="text-lg font-bold">{monthLabel(settlement.month, settlement.year)}</h2>
									<p class="font-mono text-xs text-base-content/50">
										{settlement.id.slice(0, 8)}
									</p>
								</div>
							</div>
							<StatusBadge map={SETTLEMENT_STATUS} status={settlement.status} />
						</div>

						<div class="grid gap-3 md:grid-cols-2">
							{#if settlement.ibanPaymentCount > 0}
								<div class="rounded-xl bg-base-200/60 p-4">
									<div class="mb-1 flex items-center gap-2">
										<StatusBadge map={PAYMENT_METHOD} status="iban" outline />
										<span class="text-xs text-base-content/60"
											>{settlement.ibanPaymentCount} payments</span
										>
									</div>
									<p class="text-xl font-bold">
										{money(settlement.ibanTotalAmount, settlement.ibanCurrency || 'EUR')}
									</p>
									{#if settlement.ibanPaidAt}
										<p class="mt-1 text-xs text-success">
											Paid on {formatDate(settlement.ibanPaidAt)}
											{#if settlement.ibanTransactionRef}· {settlement.ibanTransactionRef}{/if}
										</p>
									{/if}
									{#if settlement.ibanPayoutError}
										<p class="mt-1 text-xs text-error">{settlement.ibanPayoutError}</p>
									{/if}
								</div>
							{/if}
							{#if settlement.tetherPaymentCount > 0}
								<div class="rounded-xl bg-base-200/60 p-4">
									<div class="mb-1 flex items-center gap-2">
										<StatusBadge map={PAYMENT_METHOD} status="usdt" outline />
										<span class="text-xs text-base-content/60"
											>{settlement.tetherPaymentCount} payments</span
										>
									</div>
									<p class="text-xl font-bold">
										{money(settlement.tetherTotalAmount, 'USD')}
									</p>
									{#if settlement.tetherPaidAt}
										<p class="mt-1 text-xs text-success">
											Paid on {formatDate(settlement.tetherPaidAt)}
											{#if settlement.tetherTxHash}· {settlement.tetherTxHash.slice(0, 10)}…{/if}
										</p>
									{/if}
									{#if settlement.tetherPayoutError}
										<p class="mt-1 text-xs text-error">{settlement.tetherPayoutError}</p>
									{/if}
								</div>
							{/if}
						</div>

						{#if settlement.notes}
							<p class="rounded-xl bg-base-200/60 p-3 text-sm">
								<span class="font-semibold">Note:</span>
								{settlement.notes}
							</p>
						{/if}

						{#if settlement.payments.length > 0}
							<div class="flex flex-wrap gap-2 border-t border-base-200 pt-3">
								<button
									class="btn gap-2 btn-ghost btn-sm"
									aria-expanded={isExpanded}
									onclick={() => toggle(settlement.id)}
								>
									{isExpanded ? 'Hide' : 'View'}
									{settlement.payments.length}
									{settlement.payments.length === 1 ? 'payment' : 'payments'}
									<IconChevronDown
										class="size-4 transition-transform {isExpanded ? 'rotate-180' : ''}"
									/>
								</button>
								<button
									class="btn gap-2 btn-ghost btn-sm"
									onclick={() => exportSettlement(settlement)}
								>
									<IconDownload class="size-4" />
									CSV
								</button>
							</div>
						{/if}
					</div>

					{#if isExpanded && settlement.payments.length > 0}
						<div class="overflow-x-auto border-t border-base-200">
							<table class="table w-full table-sm">
								<thead>
									<tr>
										<th class="text-xs uppercase">Payment</th>
										<th class="text-xs uppercase">Method</th>
										<th class="text-xs uppercase">Amount</th>
										<th class="text-xs uppercase">Completed</th>
										<th class="text-xs uppercase">Status</th>
									</tr>
								</thead>
								<tbody>
									{#each settlement.payments as payment (payment.id)}
										<tr>
											<td class="font-mono text-xs">{payment.paymentId.slice(0, 8)}</td>
											<td
												><StatusBadge
													map={PAYMENT_METHOD}
													status={payment.paymentMethod}
													outline
												/></td
											>
											<td class="font-semibold"
												>{money(payment.businessAmount, payment.currency)}</td
											>
											<td class="text-xs">
												{payment.completedAt ? formatDateTime(payment.completedAt) : '—'}
											</td>
											<td class="text-xs capitalize">{payment.status}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</Card>
			{/each}
		</div>
	{/if}
</BaseLayout>
