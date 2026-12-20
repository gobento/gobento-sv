// src/lib/server/waitlist.ts
/**
 * The waiting list for a sold-out offer.
 *
 * People leave a row instead of refreshing the page; when a bag frees up the
 * row is notified and removed, so every freed bag pings the list once. The
 * unique (offer, account) index makes joining idempotent.
 */
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { PUBLIC_APP_URL } from '$app/env/private';
import { db } from './db';
import { businessOffers, offerWaitlist } from './schema';
import { notifyAccount } from './notifications';

/** Join the list; returns false when the person was already on it. */
export async function joinWaitlist(offerId: string, accountId: string): Promise<boolean> {
	const inserted = await db
		.insert(offerWaitlist)
		.values({ id: randomUUID(), offerId, accountId })
		.onConflictDoNothing()
		.returning({ id: offerWaitlist.id });
	return inserted.length > 0;
}

/** Leave the list; returns false when there was nothing to leave. */
export async function leaveWaitlist(offerId: string, accountId: string): Promise<boolean> {
	const deleted = await db
		.delete(offerWaitlist)
		.where(and(eq(offerWaitlist.offerId, offerId), eq(offerWaitlist.accountId, accountId)))
		.returning({ id: offerWaitlist.id });
	return deleted.length > 0;
}

export async function isOnWaitlist(offerId: string, accountId: string): Promise<boolean> {
	const [row] = await db
		.select({ id: offerWaitlist.id })
		.from(offerWaitlist)
		.where(and(eq(offerWaitlist.offerId, offerId), eq(offerWaitlist.accountId, accountId)))
		.limit(1);
	return Boolean(row);
}

export async function waitlistCount(offerId: string): Promise<number> {
	const rows = await db
		.select({ id: offerWaitlist.id })
		.from(offerWaitlist)
		.where(eq(offerWaitlist.offerId, offerId));
	return rows.length;
}

/**
 * Tell everyone waiting that a bag freed up, then clear the list: one
 * notification per freed bag, not a daily nag. Returns how many were told.
 */
export async function notifyWaitlist(offerId: string): Promise<number> {
	const [offer] = await db
		.select({ id: businessOffers.id, name: businessOffers.name })
		.from(businessOffers)
		.where(eq(businessOffers.id, offerId))
		.limit(1);
	if (!offer) return 0;

	const waiting = await db
		.select({ accountId: offerWaitlist.accountId })
		.from(offerWaitlist)
		.where(eq(offerWaitlist.offerId, offerId));
	if (waiting.length === 0) return 0;

	const base = PUBLIC_APP_URL || 'http://localhost:5173';
	await Promise.allSettled(
		waiting.map((row) =>
			notifyAccount(row.accountId, {
				title: 'A bag just freed up',
				message: `${offer.name} has a spot again. Reserve it before someone else does.`,
				tags: ['bento', 'bell'],
				priority: 'default',
				click: `${base}/offers/${offer.id}`
			})
		)
	);

	await db.delete(offerWaitlist).where(eq(offerWaitlist.offerId, offerId));
	return waiting.length;
}
