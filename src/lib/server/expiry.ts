// src/lib/server/expiry.ts
/**
 * The housekeeping sweep: everything the world has outgrown is closed here.
 *
 * Nothing in the app deleted or closed stale rows by itself, so offers past
 * their last day stayed live, unclaimed reservations kept their bags forever,
 * friend invites sat pending and abandoned payment intents never died. The
 * sweep is idempotent and safe to run at any cadence; expiring an active
 * reservation frees its bag automatically, because availability is counted
 * from active reservations.
 */
import { and, eq, isNotNull, lt } from 'drizzle-orm';
import { db } from './db';
import { businessOffers, payments, reservationInvites, reservations } from './schema';

export interface ExpirySummary {
	/** Offers paused because their valid-until date passed. */
	offers: number;
	/** Unclaimed reservations whose pickup window closed. */
	reservations: number;
	/** Pending friend invites past their deadline. */
	invites: number;
	/** Payment intents nobody completed in time. */
	payments: number;
	/** Offers that got a bag back, whose waiting lists should hear about it. */
	freedOffers: string[];
}

export async function expireStaleRecords(now = new Date()): Promise<ExpirySummary> {
	const expiredOffers = await db
		.update(businessOffers)
		.set({ isActive: false })
		.where(
			and(
				eq(businessOffers.isActive, true),
				isNotNull(businessOffers.validUntil),
				lt(businessOffers.validUntil, now)
			)
		)
		.returning({ id: businessOffers.id });

	const expiredReservations = await db
		.update(reservations)
		.set({ status: 'expired' })
		.where(and(eq(reservations.status, 'active'), lt(reservations.pickupUntil, now)))
		.returning({ id: reservations.id, offerId: reservations.offerId });

	const expiredInvites = await db
		.update(reservationInvites)
		.set({ status: 'expired' })
		.where(and(eq(reservationInvites.status, 'pending'), lt(reservationInvites.expiresAt, now)))
		.returning({ id: reservationInvites.id });

	// Only pending intents: a payment the provider is processing gets its
	// chance to settle, and a completed one is settled money, never touched.
	const expiredPayments = await db
		.update(payments)
		.set({ status: 'failed', errorMessage: 'Payment expired before it was completed' })
		.where(
			and(
				eq(payments.status, 'pending'),
				isNotNull(payments.expiresAt),
				lt(payments.expiresAt, now)
			)
		)
		.returning({ id: payments.id });

	return {
		offers: expiredOffers.length,
		reservations: expiredReservations.length,
		invites: expiredInvites.length,
		payments: expiredPayments.length,
		// Every expired bag is free again: unique offer ids, in first-seen order.
		freedOffers: [...new Set(expiredReservations.map((row) => row.offerId))]
	};
}
