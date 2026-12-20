// src/lib/server/reviews.ts
/**
 * Reviews of collected bags.
 *
 * One review per reservation, written only by the person who collected it
 * (a reservation in `claimed` or `completed` state). Public pages get an
 * average and the latest comments; the author's display name is derived
 * from the account email once and stored, so no email ever leaves the server.
 */
import { desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from './db';
import { accounts, businessOffers, offerReviews, reservations } from './schema';

export interface RatingSummary {
	/** Rounded to one decimal, 0 when there are no reviews. */
	average: number;
	count: number;
}

/** "lena.hoffmann@example.com" -> "Lena Hoffmann" (never the full address). */
export function displayNameFromEmail(email: string): string {
	const local = email.split('@')[0] ?? 'A customer';
	const words = local
		.replace(/[._-]+/g, ' ')
		.trim()
		.split(/\s+/)
		.filter(Boolean);
	if (words.length === 0) return 'A customer';
	return words.map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
}

export async function ratingForOffer(offerId: string): Promise<RatingSummary> {
	const [row] = await db
		.select({
			average: sql<number>`coalesce(avg(${offerReviews.rating}), 0)::float`,
			count: sql<number>`count(*)::int`
		})
		.from(offerReviews)
		.where(eq(offerReviews.offerId, offerId));
	return { average: Math.round((row?.average ?? 0) * 10) / 10, count: row?.count ?? 0 };
}

export async function ratingForBusiness(businessAccountId: string): Promise<RatingSummary> {
	const [row] = await db
		.select({
			average: sql<number>`coalesce(avg(${offerReviews.rating}), 0)::float`,
			count: sql<number>`count(*)::int`
		})
		.from(offerReviews)
		.where(eq(offerReviews.businessAccountId, businessAccountId));
	return { average: Math.round((row?.average ?? 0) * 10) / 10, count: row?.count ?? 0 };
}

export async function recentReviewsForOffer(
	offerId: string,
	limit = 5
): Promise<
	{ id: string; rating: number; comment: string | null; authorName: string; createdAt: Date }[]
> {
	return db
		.select({
			id: offerReviews.id,
			rating: offerReviews.rating,
			comment: offerReviews.comment,
			authorName: offerReviews.authorName,
			createdAt: offerReviews.createdAt
		})
		.from(offerReviews)
		.where(eq(offerReviews.offerId, offerId))
		.orderBy(desc(offerReviews.createdAt))
		.limit(limit);
}

/** Latest reviews across every offer of one business, for its page. */
export async function recentReviewsForBusiness(
	businessAccountId: string,
	limit = 5
): Promise<
	{
		id: string;
		rating: number;
		comment: string | null;
		authorName: string;
		createdAt: Date;
		offerName: string;
	}[]
> {
	return db
		.select({
			id: offerReviews.id,
			rating: offerReviews.rating,
			comment: offerReviews.comment,
			authorName: offerReviews.authorName,
			createdAt: offerReviews.createdAt,
			offerName: businessOffers.name
		})
		.from(offerReviews)
		.innerJoin(businessOffers, eq(offerReviews.offerId, businessOffers.id))
		.where(eq(offerReviews.businessAccountId, businessAccountId))
		.orderBy(desc(offerReviews.createdAt))
		.limit(limit);
}

export async function reviewForReservation(
	reservationId: string
): Promise<{ id: string; rating: number; comment: string | null; createdAt: Date } | null> {
	const [row] = await db
		.select({
			id: offerReviews.id,
			rating: offerReviews.rating,
			comment: offerReviews.comment,
			createdAt: offerReviews.createdAt
		})
		.from(offerReviews)
		.where(eq(offerReviews.reservationId, reservationId))
		.limit(1);
	return row ?? null;
}

/** Whether this account may still review the reservation (collected, not yet reviewed). */
export async function canReviewReservation(
	reservationId: string,
	accountId: string
): Promise<boolean> {
	const [row] = await db
		.select({ status: reservations.status, ownerId: reservations.userAccountId })
		.from(reservations)
		.where(eq(reservations.id, reservationId))
		.limit(1);
	if (!row || row.ownerId !== accountId) return false;
	if (row.status !== 'claimed' && row.status !== 'completed') return false;
	return (await reviewForReservation(reservationId)) === null;
}

export interface ReviewInput {
	reservationId: string;
	accountId: string;
	rating: number;
	comment?: string | null;
}

/**
 * Write a review for a collected bag. Everything is re-checked here, so the
 * form cannot be replayed for another reservation or before a pickup.
 */
export async function createOfferReview(
	input: ReviewInput
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
	const rating = Math.round(input.rating);
	if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
		return { ok: false, error: 'Pick a rating from 1 to 5 stars' };
	}
	const comment = input.comment?.trim().slice(0, 500) || null;

	const [reservation] = await db
		.select({
			ownerId: reservations.userAccountId,
			status: reservations.status,
			offerId: businessOffers.id,
			businessAccountId: businessOffers.businessAccountId
		})
		.from(reservations)
		.innerJoin(businessOffers, eq(reservations.offerId, businessOffers.id))
		.where(eq(reservations.id, input.reservationId))
		.limit(1);
	if (!reservation || reservation.ownerId !== input.accountId) {
		return { ok: false, error: 'Reservation not found' };
	}
	if (reservation.status !== 'claimed' && reservation.status !== 'completed') {
		return { ok: false, error: 'You can review a bag once you have collected it' };
	}
	if (await reviewForReservation(input.reservationId)) {
		return { ok: false, error: 'This order has already been reviewed' };
	}

	const [account] = await db
		.select({ email: accounts.email })
		.from(accounts)
		.where(eq(accounts.id, input.accountId))
		.limit(1);
	const id = randomUUID();
	try {
		await db.insert(offerReviews).values({
			id,
			reservationId: input.reservationId,
			offerId: reservation.offerId,
			businessAccountId: reservation.businessAccountId,
			userAccountId: input.accountId,
			authorName: displayNameFromEmail(account?.email ?? ''),
			rating,
			comment
		});
	} catch {
		// The unique reservation index is the last line of defence.
		return { ok: false, error: 'This order has already been reviewed' };
	}
	return { ok: true, id };
}
