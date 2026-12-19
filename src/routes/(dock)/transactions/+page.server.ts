// src/routes/transactions/+page.server.ts
import { db } from '#lib/server/db.js';
import {
	monthlySettlements,
	settlementPayments,
	payments,
	businessWallets
} from '#lib/server/schema.js';
import { eq, desc, inArray } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const account = locals.account!;

	if (account.accountType !== 'business') {
		throw error(403, 'Only businesses can access transactions');
	}

	// Wallet configuration and settlements are independent: fetch both at once.
	const [wallet, settlements] = await Promise.all([
		db.query.businessWallets.findFirst({
			where: eq(businessWallets.accountId, account.id)
		}),
		// All settlements for this business, most recent first.
		db
			.select()
			.from(monthlySettlements)
			.where(eq(monthlySettlements.businessAccountId, account.id))
			.orderBy(desc(monthlySettlements.year), desc(monthlySettlements.month))
	]);

	// Get detailed payment information for every settlement in one query
	const settlementIds = settlements.map((settlement) => settlement.id);
	const paymentRows =
		settlementIds.length > 0
			? await db
					.select({
						settlementId: settlementPayments.settlementId,
						id: settlementPayments.id,
						paymentId: settlementPayments.paymentId,
						businessAmount: settlementPayments.businessAmount,
						currency: settlementPayments.currency,
						paymentMethod: settlementPayments.paymentMethod,
						addedAt: settlementPayments.addedAt,
						offerId: payments.offerId,
						completedAt: payments.completedAt,
						status: payments.status
					})
					.from(settlementPayments)
					.innerJoin(payments, eq(settlementPayments.paymentId, payments.id))
					.where(inArray(settlementPayments.settlementId, settlementIds))
					.orderBy(desc(settlementPayments.addedAt))
			: [];

	type SettlementPayment = Omit<(typeof paymentRows)[number], 'settlementId'>;
	const paymentsBySettlement = new Map<string, SettlementPayment[]>();
	for (const { settlementId, ...payment } of paymentRows) {
		const list = paymentsBySettlement.get(settlementId) ?? [];
		list.push(payment);
		paymentsBySettlement.set(settlementId, list);
	}

	const settlementsWithPayments = settlements.map((settlement) => ({
		...settlement,
		payments: paymentsBySettlement.get(settlement.id) ?? []
	}));

	// Calculate summary statistics
	const totalPendingIban = settlements
		.filter((s) => ['pending', 'processing', 'partially_paid'].includes(s.status))
		.reduce((sum, s) => sum + s.ibanTotalAmount, 0);

	const totalPendingTether = settlements
		.filter((s) => ['pending', 'processing', 'partially_paid'].includes(s.status))
		.reduce((sum, s) => sum + s.tetherTotalAmount, 0);

	const totalPaidIban = settlements
		.filter((s) => s.ibanPaidAt !== null)
		.reduce((sum, s) => sum + s.ibanTotalAmount, 0);

	const totalPaidTether = settlements
		.filter((s) => s.tetherPaidAt !== null)
		.reduce((sum, s) => sum + s.tetherTotalAmount, 0);

	return {
		settlements: settlementsWithPayments,
		wallet,
		summary: {
			totalPendingIban,
			totalPendingTether,
			totalPaidIban,
			totalPaidTether,
			totalSettlements: settlements.length,
			pendingSettlements: settlements.filter((s) => s.status === 'pending').length
		}
	};
};
