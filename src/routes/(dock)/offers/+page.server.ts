// src/routes/(dock)/offers/+page.server.ts
import { db } from '#lib/server/db.js';
import {
	businessOffers,
	businessLocations,
	businessProfiles,
	files,
	reservations
} from '#lib/server/schema.js';
import { eq, and, asc, desc, gt, gte, lte, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { error, fail } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';
import { notifyWaitlist } from '#lib/server/waitlist.js';
import type { PageServerLoad, Actions } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const account = locals.account!;

	if (account.accountType !== 'business') {
		throw error(403, 'Only business accounts can access offers');
	}

	// Offer creation is gated until a moderator approves the business
	const [profile] = await db
		.select({ verificationStatus: businessProfiles.verificationStatus })
		.from(businessProfiles)
		.where(eq(businessProfiles.accountId, account.id))
		.limit(1);
	const verificationStatus = profile?.verificationStatus ?? 'pending';

	// Parse filter/sort query params
	const statusParam = url.searchParams.get('status'); // 'active' | 'inactive' | null
	const recurringParam = url.searchParams.get('recurring'); // 'recurring' | 'onetime' | null
	const sortParam = url.searchParams.get('sort'); // 'price_asc' | 'price_desc' | 'newest' | null
	const minAmountParam = url.searchParams.get('minAmount');
	const maxAmountParam = url.searchParams.get('maxAmount');

	const minAmount = minAmountParam ? parseInt(minAmountParam, 10) : null;
	const maxAmount = maxAmountParam ? parseInt(maxAmountParam, 10) : null;

	// Build filter conditions
	const conditions: SQL[] = [eq(businessOffers.businessAccountId, account.id)];

	if (statusParam === 'active') {
		conditions.push(eq(businessOffers.isActive, true));
	} else if (statusParam === 'inactive') {
		conditions.push(eq(businessOffers.isActive, false));
	}

	if (recurringParam === 'recurring') {
		conditions.push(eq(businessOffers.isRecurring, true));
	} else if (recurringParam === 'onetime') {
		conditions.push(eq(businessOffers.isRecurring, false));
	}

	if (minAmount !== null && !isNaN(minAmount)) {
		conditions.push(gte(businessOffers.quantity, minAmount));
	}

	if (maxAmount !== null && !isNaN(maxAmount)) {
		conditions.push(lte(businessOffers.quantity, maxAmount));
	}

	// Determine sort order
	const orderBy =
		sortParam === 'price_asc'
			? asc(businessOffers.price)
			: sortParam === 'price_desc'
				? desc(businessOffers.price)
				: desc(businessOffers.createdAt);

	// Fetch offers for this business with complete information
	const rows = await db
		.select({
			id: businessOffers.id,
			name: businessOffers.name,
			description: businessOffers.description,
			price: businessOffers.price,
			originalValue: businessOffers.originalValue,
			currency: businessOffers.currency,
			isActive: businessOffers.isActive,
			isRecurring: businessOffers.isRecurring,
			validUntil: businessOffers.validUntil,
			quantity: businessOffers.quantity,
			pickupTimeFrom: businessOffers.pickupTimeFrom,
			pickupTimeUntil: businessOffers.pickupTimeUntil,
			createdAt: businessOffers.createdAt,
			locationId: businessOffers.locationId,
			locationName: businessLocations.name,
			locationCity: businessLocations.city,
			locationProvince: businessLocations.province,
			imageKey: files.key
		})
		.from(businessOffers)
		.leftJoin(businessLocations, eq(businessOffers.locationId, businessLocations.id))
		.leftJoin(files, eq(businessOffers.imageId, files.id))
		.where(and(...conditions))
		.orderBy(orderBy);

	// Count active reservations per offer so we can warn before deletion
	const offerIds = rows.map((r) => r.id);
	const reservationCounts =
		offerIds.length > 0
			? await db
					.select({
						offerId: reservations.offerId,
						count: sql<number>`cast(count(*) as integer)`
					})
					.from(reservations)
					.where(and(inArray(reservations.offerId, offerIds), eq(reservations.status, 'active')))
					.groupBy(reservations.offerId)
			: [];
	const reservationCountMap = new Map(reservationCounts.map((r) => [r.offerId, r.count]));

	// Generate signed URLs for each offer's own image
	const offers = await Promise.all(
		rows.map(async ({ imageKey, ...offer }) => ({
			...offer,
			reservedCount: reservationCountMap.get(offer.id) ?? 0,
			imageUrl: imageKey ? await getSignedDownloadUrl(imageKey) : null
		}))
	);

	// Unfiltered stats for the summary bar, aggregated in the database
	const [statsRow] = await db
		.select({
			total: sql<number>`count(*)::int`,
			active: sql<number>`count(*) FILTER (WHERE ${businessOffers.isActive})::int`,
			allLocations: sql<number>`count(*) FILTER (WHERE ${businessOffers.locationId} IS NULL)::int`
		})
		.from(businessOffers)
		.where(eq(businessOffers.businessAccountId, account.id));

	const stats = {
		total: statsRow?.total ?? 0,
		active: statsRow?.active ?? 0,
		allLocations: statsRow?.allLocations ?? 0
	};

	return {
		offers,
		stats,
		verificationStatus,
		filters: {
			status: statusParam ?? 'all',
			recurring: recurringParam ?? 'all',
			sort: sortParam ?? 'newest',
			minAmount: minAmount !== null && !isNaN(minAmount) ? minAmount : null,
			maxAmount: maxAmount !== null && !isNaN(maxAmount) ? maxAmount : null
		}
	};
};

/** Loads an offer only if it belongs to the signed-in business. */
async function ownOffer(offerId: FormDataEntryValue | null, accountId: string) {
	if (typeof offerId !== 'string' || !offerId) return null;
	const [offer] = await db
		.select()
		.from(businessOffers)
		.where(and(eq(businessOffers.id, offerId), eq(businessOffers.businessAccountId, accountId)))
		.limit(1);
	return offer ?? null;
}

function requireBusiness(locals: App.Locals) {
	const account = locals.account;
	if (!account || account.accountType !== 'business') {
		throw error(403, 'Only business accounts can manage offers');
	}
	return account;
}

export const actions: Actions = {
	setActive: async ({ request, locals }) => {
		const account = requireBusiness(locals);
		const formData = await request.formData();
		const offer = await ownOffer(formData.get('offerId'), account.id);
		if (!offer) return fail(404, { message: 'Offer not found' });

		await db
			.update(businessOffers)
			.set({ isActive: formData.get('active') === 'true' })
			.where(eq(businessOffers.id, offer.id));
		if (formData.get('active') === 'true') {
			// A reactivated offer has bags again: tell whoever is waiting.
			notifyWaitlist(offer.id).catch((e) => console.error('Failed to notify the waitlist:', e));
		}
		return { success: true };
	},

	/** Pause or activate every offer of this business in one go. */
	setAllActive: async ({ request, locals }) => {
		const account = requireBusiness(locals);
		const active = (await request.formData()).get('active') === 'true';
		const updated = await db
			.update(businessOffers)
			.set({ isActive: active })
			.where(
				active
					? and(
							eq(businessOffers.businessAccountId, account.id),
							or(isNull(businessOffers.validUntil), gt(businessOffers.validUntil, new Date()))
						)
					: eq(businessOffers.businessAccountId, account.id)
			)
			.returning({ id: businessOffers.id });
		if (active) {
			// A reopened offer has bags again: tell whoever is waiting.
			for (const row of updated) {
				notifyWaitlist(row.id).catch((e) => console.error('Failed to notify the waitlist:', e));
			}
		}
		return { success: true, count: updated.length };
	},

	duplicateOffer: async ({ request, locals }) => {
		const account = requireBusiness(locals);
		const formData = await request.formData();
		const offer = await ownOffer(formData.get('offerId'), account.id);
		if (!offer) return fail(404, { message: 'Offer not found' });

		try {
			await db.insert(businessOffers).values({
				...offer,
				id: randomUUID(),
				name: `${offer.name} (copy)`,
				isActive: false,
				validUntil: null
			});
			return { success: true };
		} catch (e) {
			console.error('Failed to duplicate offer:', e);
			return fail(500, { message: 'Failed to duplicate offer' });
		}
	},

	deleteOffer: async ({ request, locals }) => {
		const account = locals.account;

		if (!account || account.accountType !== 'business') {
			return fail(403, { message: 'Only business accounts can delete offers' });
		}

		const formData = await request.formData();
		const offerId = formData.get('offerId') as string;

		if (!offerId) {
			return fail(400, { message: 'Offer ID is required' });
		}

		// Verify the offer exists and belongs to this business
		const [offer] = await db
			.select({ id: businessOffers.id })
			.from(businessOffers)
			.where(and(eq(businessOffers.id, offerId), eq(businessOffers.businessAccountId, account.id)))
			.limit(1);

		if (!offer) {
			return fail(404, { message: 'Offer not found' });
		}

		try {
			// Reservations reference the offer with onDelete cascade, so they are
			// removed automatically together with the offer.
			await db.delete(businessOffers).where(eq(businessOffers.id, offerId));
			return { success: true };
		} catch (e) {
			console.error('Failed to delete offer:', e);
			return fail(500, { message: 'Failed to delete offer' });
		}
	}
} satisfies Actions;
