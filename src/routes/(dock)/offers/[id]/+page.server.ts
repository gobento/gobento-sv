// src/routes/(dock)/offers/[id]/+page.server.ts
import { error, fail, redirect } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { db } from '#lib/server/db.js';
import {
	businessOffers,
	businessLocations,
	businessProfiles,
	files,
	accounts,
	reservations,
	businessWallets,
	complaints
} from '#lib/server/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';
import { priceWithMargin } from '#lib/server/payments/currency.js';
import { randomUUID } from 'crypto';
import * as v from 'valibot';
import { complaintSchema, COMPLAINT_CATEGORY_LABELS } from '#lib/complaints.js';
import { notifyComplaint } from '#lib/server/notifications.js';
import { isOnWaitlist, joinWaitlist, leaveWaitlist, waitlistCount } from '#lib/server/waitlist.js';
import { ratingForBusiness, ratingForOffer, recentReviewsForOffer } from '#lib/server/reviews.js';

export const load: PageServerLoad = async ({ params, locals }) => {
	const account = locals.account!;

	// Fetch offer with location and business details
	const offerFiles = alias(files, 'offerFiles');
	const locationFiles = alias(files, 'locationFiles');
	const offerData = await db
		.select({
			offer: businessOffers,
			location: businessLocations,
			business: businessProfiles,
			businessAccount: accounts,
			logo: files,
			offerImage: offerFiles,
			locationImage: locationFiles
		})
		.from(businessOffers)
		.leftJoin(businessLocations, eq(businessOffers.locationId, businessLocations.id))
		.leftJoin(offerFiles, eq(businessOffers.imageId, offerFiles.id))
		.leftJoin(locationFiles, eq(businessLocations.imageId, locationFiles.id))
		.innerJoin(accounts, eq(businessOffers.businessAccountId, accounts.id))
		.innerJoin(businessProfiles, eq(accounts.id, businessProfiles.accountId))
		.innerJoin(files, eq(businessProfiles.profilePictureId, files.id))
		.where(eq(businessOffers.id, params.id))
		.limit(1);

	if (!offerData.length) {
		throw error(404, 'Offer not found');
	}

	const { offer, location, business, logo, offerImage, locationImage } = offerData[0];

	const [[wallet], [reservationCount], [existingReservation]] = await Promise.all([
		db
			.select()
			.from(businessWallets)
			.where(eq(businessWallets.accountId, offer.businessAccountId))
			.limit(1),
		// Count active reservations for this offer
		db
			.select({ count: sql<number>`cast(count(*) as integer)` })
			.from(reservations)
			.where(and(eq(reservations.offerId, offer.id), eq(reservations.status, 'active'))),
		// Check for existing active reservation by current user
		offer.isActive
			? db
					.select()
					.from(reservations)
					.where(
						and(
							eq(reservations.offerId, offer.id),
							eq(reservations.userAccountId, account.id),
							eq(reservations.status, 'active')
						)
					)
					.limit(1)
			: Promise.resolve([])
	]);

	if (!wallet || (!wallet.ibanEnabled && !wallet.tetherEnabled)) {
		throw error(500, 'Business has not configured payment methods');
	}

	const activeReservationCount = reservationCount?.count || 0;
	const availableQuantity = offer.quantity - activeReservationCount;
	const userReservation = existingReservation ?? null;

	const isOwner = account.id === offer.businessAccountId;
	const isUser = account.accountType === 'user';
	const isCharity = account.accountType === 'charity';
	// The waiting list only matters to people who could take a bag.
	const [onWaitlist, waiting] = isOwner
		? [false, 0]
		: await Promise.all([isOnWaitlist(offer.id, account.id), waitlistCount(offer.id)]);
	const [logoUrl, offerImageUrl, locationImageUrl] = await Promise.all([
		getSignedDownloadUrl(logo.key),
		offerImage ? getSignedDownloadUrl(offerImage.key) : null,
		locationImage ? getSignedDownloadUrl(locationImage.key) : null
	]);

	// What customers said about this bag (and this shop) after collecting one.
	const [rating, businessRating, reviews] = await Promise.all([
		ratingForOffer(offer.id),
		ratingForBusiness(offer.businessAccountId),
		recentReviewsForOffer(offer.id)
	]);

	const result = {
		offer: {
			...offer,
			imageUrl: offerImageUrl,
			displayPrice: priceWithMargin(offer.price),
			displayOriginalValue: offer.originalValue
		},
		location: location
			? {
					...location,
					imageUrl: locationImageUrl
				}
			: null,
		business: {
			id: business.accountId,
			name: business.name,
			description: business.description,
			businessType: business.businessType,
			country: business.country
		},
		logo: {
			id: logo.id,
			url: logoUrl,
			fileName: logo.fileName
		},
		availability: {
			total: offer.quantity,
			reserved: activeReservationCount,
			available: availableQuantity
		},
		isOwner,
		isUser,
		isCharity,
		waitlist: { joined: onWaitlist, count: waiting },
		rating,
		businessRating,
		reviews,

		isReserved: activeReservationCount >= offer.quantity,
		userReservation: userReservation
			? {
					id: userReservation.id,
					reservedAt: userReservation.reservedAt,
					pickupFrom: userReservation.pickupFrom,
					pickupUntil: userReservation.pickupUntil,
					claimToken: userReservation.claimToken
				}
			: null
	};

	return result;
};

export const actions: Actions = {
	/** Join the waiting list of a sold-out offer; idempotent. */
	joinWaitlist: async ({ params, locals }) => {
		const account = locals.account!;
		if (account.accountType !== 'user' && account.accountType !== 'charity') {
			return fail(403, { waitlist: { error: 'Only customers and charities can wait for a bag' } });
		}
		const [offer] = await db
			.select({ id: businessOffers.id, isActive: businessOffers.isActive })
			.from(businessOffers)
			.where(eq(businessOffers.id, params.id))
			.limit(1);
		if (!offer || !offer.isActive) return fail(404, { waitlist: { error: 'Offer not found' } });
		await joinWaitlist(offer.id, account.id);
		return { waitlist: { success: true, joined: true } };
	},

	/** Leave it again; the row is only removed for the signed-in account. */
	leaveWaitlist: async ({ params, locals }) => {
		const account = locals.account!;
		if (account.accountType !== 'user' && account.accountType !== 'charity') {
			return fail(403, { waitlist: { error: 'Only customers and charities can wait for a bag' } });
		}
		await leaveWaitlist(params.id, account.id);
		return { waitlist: { success: true, joined: false } };
	},

	// Charities collect surplus food for free (it's a donation), so this creates a
	// reservation directly without going through the payment flow.
	reservePickup: async ({ params, locals, request }) => {
		const account = locals.account!;

		if (account.accountType !== 'charity') {
			return fail(403, { pickup: { error: 'Only charity accounts can reserve a free pickup' } });
		}

		const formData = await request.formData();
		const pickupDateStr = formData.get('pickupDate');

		const [offer] = await db
			.select()
			.from(businessOffers)
			.where(eq(businessOffers.id, params.id))
			.limit(1);

		if (!offer) {
			return fail(404, { pickup: { error: 'Offer not found' } });
		}

		if (!offer.isActive) {
			return fail(400, { pickup: { error: 'This offer is no longer available' } });
		}

		// Prevent a charity from double-reserving the same offer
		const [existing] = await db
			.select({ id: reservations.id })
			.from(reservations)
			.where(
				and(
					eq(reservations.offerId, offer.id),
					eq(reservations.userAccountId, account.id),
					eq(reservations.status, 'active')
				)
			)
			.limit(1);

		if (existing) {
			throw redirect(303, `/reservations/${existing.id}`);
		}

		// Respect the available quantity
		const [{ count }] = await db
			.select({ count: sql<number>`cast(count(*) as integer)` })
			.from(reservations)
			.where(and(eq(reservations.offerId, offer.id), eq(reservations.status, 'active')));

		if ((count ?? 0) >= offer.quantity) {
			return fail(400, { pickup: { error: 'All bags for this offer are already reserved' } });
		}

		const pickupFrom =
			typeof pickupDateStr === 'string' && pickupDateStr ? new Date(pickupDateStr) : new Date();

		if (isNaN(pickupFrom.getTime())) {
			return fail(400, { pickup: { error: 'Invalid pickup date' } });
		}

		const pickupUntil = new Date(pickupFrom.getTime() + 3600000);

		let reservationId: string;
		try {
			const [reservation] = await db
				.insert(reservations)
				.values({
					id: randomUUID(),
					offerId: offer.id,
					userAccountId: account.id,
					status: 'active',
					pickupFrom,
					pickupUntil,
					claimToken: `CLAIM-${randomUUID()}`
				})
				.returning();
			reservationId = reservation.id;
		} catch (err) {
			console.error('Error creating charity pickup reservation:', err);
			return fail(500, { pickup: { error: 'Failed to reserve pickup. Please try again.' } });
		}

		throw redirect(303, `/reservations/${reservationId}`);
	},

	submitComplaint: async ({ params, locals, request }) => {
		const account = locals.account!;

		if (account.accountType !== 'user') {
			return fail(403, { complaint: { error: 'Only users can report a problem' } });
		}

		const formData = await request.formData();
		const parsed = v.safeParse(complaintSchema, {
			category: formData.get('category'),
			message: formData.get('message')
		});

		if (!parsed.success) {
			return fail(400, {
				complaint: { error: parsed.issues[0]?.message ?? 'Please check your input and try again' }
			});
		}

		const [offer] = await db
			.select({
				id: businessOffers.id,
				name: businessOffers.name,
				businessAccountId: businessOffers.businessAccountId,
				locationId: businessOffers.locationId
			})
			.from(businessOffers)
			.where(eq(businessOffers.id, params.id))
			.limit(1);

		if (!offer) {
			return fail(404, { complaint: { error: 'Offer not found' } });
		}

		try {
			await db.insert(complaints).values({
				id: randomUUID(),
				reporterAccountId: account.id,
				businessAccountId: offer.businessAccountId,
				targetType: 'offer',
				offerId: offer.id,
				locationId: offer.locationId,
				category: parsed.output.category,
				message: parsed.output.message
			});

			await notifyComplaint({
				businessAccountId: offer.businessAccountId,
				targetType: 'offer',
				targetName: offer.name,
				categoryLabel: COMPLAINT_CATEGORY_LABELS[parsed.output.category]
			});

			return { complaint: { success: true } };
		} catch (err) {
			console.error('Error submitting complaint:', err);
			return fail(500, { complaint: { error: 'Failed to submit complaint. Please try again.' } });
		}
	}
};
