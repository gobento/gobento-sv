import { db } from '#lib/server/db.js';
import {
	reservations,
	businessOffers,
	businessLocations,
	businessProfiles,
	files,
	offerReviews
} from '#lib/server/schema.js';
import { eq, and, desc, inArray } from 'drizzle-orm';
import { priceWithMargin } from '#lib/server/payments/currency.js';
import { error, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';
import { getReservationReceipt } from '#lib/server/pdf/getReservationReceipt.js';

export const load: PageServerLoad = async ({ locals }) => {
	const account = locals.account!;
	if (account.accountType !== 'user' && account.accountType !== 'charity') {
		throw error(403, 'Only user and charity accounts can access reservations');
	}

	// A missed pickup stays "active" until someone looks at it; settle those
	// first so the list never shows an order as upcoming after its window closed.
	const rows = await db
		.select({
			id: reservations.id,
			status: reservations.status,
			pickupFrom: reservations.pickupFrom,
			pickupUntil: reservations.pickupUntil,
			offerName: businessOffers.name,
			price: businessOffers.price,
			currency: businessOffers.currency,
			locationName: businessLocations.name,
			city: businessLocations.city,
			businessName: businessProfiles.name,
			logoKey: files.key,
			// One review per reservation at most; its id marks the order reviewed.
			reviewId: offerReviews.id
		})
		.from(reservations)
		.innerJoin(businessOffers, eq(reservations.offerId, businessOffers.id))
		.leftJoin(businessLocations, eq(businessOffers.locationId, businessLocations.id))
		.innerJoin(businessProfiles, eq(businessOffers.businessAccountId, businessProfiles.accountId))
		.leftJoin(files, eq(businessProfiles.profilePictureId, files.id))
		.leftJoin(offerReviews, eq(offerReviews.reservationId, reservations.id))
		.where(eq(reservations.userAccountId, account.id))
		.orderBy(desc(reservations.pickupFrom));

	// Only write when this visit actually finds an expired order - a plain view
	// of the list must not run an UPDATE.
	const now = new Date();
	const isExpired = (row: (typeof rows)[number]) =>
		row.status === 'active' && row.pickupUntil < now;
	const expiredIds = rows.filter(isExpired).map((row) => row.id);
	if (expiredIds.length > 0) {
		await db
			.update(reservations)
			.set({ status: 'expired' })
			.where(and(eq(reservations.userAccountId, account.id), inArray(reservations.id, expiredIds)));
	}

	// Many orders share a business, so sign each logo only once.
	const logoKeys = [...new Set(rows.map((row) => row.logoKey).filter((key) => key !== null))];
	const logoUrls = new Map(
		await Promise.all(logoKeys.map(async (key) => [key, await getSignedDownloadUrl(key)] as const))
	);

	const isCharity = account.accountType === 'charity';

	return {
		isCharity,
		reservations: rows.map((row) => {
			const { logoKey, price, reviewId, ...rest } = row;
			return {
				...rest,
				status: isExpired(row) ? 'expired' : row.status,
				// Charities reserve donated bags; only customers pay.
				price: isCharity ? null : priceWithMargin(price),
				logoUrl: logoKey ? (logoUrls.get(logoKey) ?? null) : null,
				reviewed: reviewId !== null
			};
		})
	};
};

export const actions: Actions = {
	downloadReceipt: async ({ request, locals }) => {
		const session = locals.session;
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const formData = await request.formData();
		const reservationId = formData.get('reservationId');

		if (typeof reservationId !== 'string' || !reservationId) {
			return fail(400, { error: 'Reservation ID is required' });
		}

		const result = await getReservationReceipt(reservationId, session.accountId);

		if (!result.ok) {
			return fail(result.status, { error: result.message });
		}

		return {
			success: true,
			receipt: { base64: result.base64, filename: result.filename }
		};
	}
};
