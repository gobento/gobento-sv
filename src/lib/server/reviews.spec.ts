// src/lib/server/reviews.spec.ts
// Ratings and reviews against the seeded in-process database.
import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { db } from './db';
import { offerReviews, reservations } from './schema';
import {
	canReviewReservation,
	createOfferReview,
	displayNameFromEmail,
	ratingForOffer,
	recentReviewsForOffer,
	reviewForReservation
} from './reviews';
import { DEMO_ACCOUNTS } from './mock/demo-accounts';

describe('reviews', () => {
	it('turns an email into a display name, never the address', () => {
		expect(displayNameFromEmail('lena.hoffmann@example.com')).toBe('Lena Hoffmann');
		expect(displayNameFromEmail('omid_rahimi@example.com')).toBe('Omid Rahimi');
		expect(displayNameFromEmail('no-reply@example.com')).toBe('No Reply');
		expect(displayNameFromEmail('@example.com')).toBe('A customer');
	});

	it('summarises the seeded ratings, newest comment first', async () => {
		const rating = await ratingForOffer('offer-pastry-bag');
		expect(rating.count).toBe(2);
		expect(rating.average).toBe(4.5);

		const recent = await recentReviewsForOffer('offer-pastry-bag');
		expect(recent).toHaveLength(2);
		// Omid reviewed a day later than Lena.
		expect(recent[0].authorName).toBe('Omid Rahimi');
		expect(recent[0].rating).toBe(4);
	});

	it('accepts exactly one review per collected reservation', async () => {
		const reviewed = new Set(
			(await db.select({ id: offerReviews.reservationId }).from(offerReviews)).map((r) => r.id)
		);
		const completed = await db
			.select({ id: reservations.id })
			.from(reservations)
			.where(
				and(
					eq(reservations.userAccountId, DEMO_ACCOUNTS.user),
					eq(reservations.status, 'completed')
				)
			);
		const target = completed.find((row) => !reviewed.has(row.id));
		expect(target).toBeDefined();

		expect(await canReviewReservation(target!.id, DEMO_ACCOUNTS.user)).toBe(true);
		const first = await createOfferReview({
			reservationId: target!.id,
			accountId: DEMO_ACCOUNTS.user,
			rating: 4,
			comment: 'Fresh and friendly.'
		});
		expect(first.ok).toBe(true);
		expect(await reviewForReservation(target!.id)).not.toBeNull();
		expect(await canReviewReservation(target!.id, DEMO_ACCOUNTS.user)).toBe(false);

		const second = await createOfferReview({
			reservationId: target!.id,
			accountId: DEMO_ACCOUNTS.user,
			rating: 5
		});
		expect(second.ok).toBe(false);
	});

	it('refuses uncollected bags, other people and impossible ratings', async () => {
		const [active] = await db
			.select({ id: reservations.id })
			.from(reservations)
			.where(
				and(eq(reservations.userAccountId, DEMO_ACCOUNTS.user), eq(reservations.status, 'active'))
			)
			.limit(1);
		expect(active).toBeDefined();
		expect(
			(
				await createOfferReview({
					reservationId: active!.id,
					accountId: DEMO_ACCOUNTS.user,
					rating: 5
				})
			).ok
		).toBe(false);

		const [collected] = await db
			.select({ id: reservations.id })
			.from(reservations)
			.where(
				and(eq(reservations.userAccountId, DEMO_ACCOUNTS.user), eq(reservations.status, 'claimed'))
			)
			.limit(1);
		if (collected) {
			expect(
				(
					await createOfferReview({
						reservationId: collected.id,
						accountId: DEMO_ACCOUNTS.charity,
						rating: 5
					})
				).ok
			).toBe(false);
			expect(
				(
					await createOfferReview({
						reservationId: collected.id,
						accountId: DEMO_ACCOUNTS.user,
						rating: 9
					})
				).ok
			).toBe(false);
		}
	});
});
