// src/routes/(dock)/offers/[id]/edit/+page.server.ts
/**
 * Edit an existing offer. Only the business that owns it may load or save it;
 * the image is optional (keeping the current one is the default), and the
 * quantity can never be lowered below the bags already reserved.
 */
import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Actions, PageServerLoad } from './$types';
import { db } from '#lib/server/db.js';
import { businessLocations, businessOffers, files, reservations } from '#lib/server/schema.js';
import { getSignedDownloadUrl, uploadImageWithPreset } from '#lib/server/backblaze.js';
import { notifyWaitlist, waitlistCount } from '#lib/server/waitlist.js';

async function ownOffer(id: string, accountId: string) {
	const [offer] = await db
		.select()
		.from(businessOffers)
		.where(and(eq(businessOffers.id, id), eq(businessOffers.businessAccountId, accountId)))
		.limit(1);
	return offer ?? null;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const account = locals.account!;
	if (account.accountType !== 'business')
		throw error(403, 'Only business accounts can edit offers');

	const offer = await ownOffer(params.id, account.id);
	if (!offer) throw error(404, 'Offer not found');

	const [locations, image, [reserved], waiting] = await Promise.all([
		db
			.select({
				id: businessLocations.id,
				name: businessLocations.name,
				city: businessLocations.city,
				province: businessLocations.province
			})
			.from(businessLocations)
			.where(eq(businessLocations.businessAccountId, account.id))
			.orderBy(businessLocations.name),
		offer.imageId
			? db.select({ key: files.key }).from(files).where(eq(files.id, offer.imageId)).limit(1)
			: Promise.resolve([]),
		db
			.select({ count: sql<number>`cast(count(*) as integer)` })
			.from(reservations)
			.where(and(eq(reservations.offerId, offer.id), eq(reservations.status, 'active'))),
		waitlistCount(offer.id)
	]);

	return {
		offer: {
			...offer,
			pickupTimeFrom: offer.pickupTimeFrom.slice(0, 5),
			pickupTimeUntil: offer.pickupTimeUntil.slice(0, 5),
			validUntil: offer.validUntil ? offer.validUntil.toISOString().slice(0, 10) : ''
		},
		locations,
		reservedCount: reserved?.count ?? 0,
		waitlistCount: waiting,
		imageUrl: image[0] ? await getSignedDownloadUrl(image[0].key) : null
	};
};

const TIME_PATTERN = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;

export const actions: Actions = {
	default: async ({ params, locals, request }) => {
		const account = locals.account!;
		if (account.accountType !== 'business') {
			return fail(403, { message: 'Only business accounts can edit offers' });
		}

		const offer = await ownOffer(params.id, account.id);
		if (!offer) return fail(404, { message: 'Offer not found' });

		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const description = String(form.get('description') ?? '').trim();
		const originalValue = Number(form.get('originalValue'));
		const price = Number(form.get('price'));
		const quantity = Number(form.get('quantity'));
		const locationId = String(form.get('locationId') ?? '');
		const isRecurring = form.get('isRecurring') === 'on';
		const isActive = form.get('isActive') === 'on';
		const pickupTimeFrom = String(form.get('pickupTimeFrom') ?? '');
		const pickupTimeUntil = String(form.get('pickupTimeUntil') ?? '');
		const validUntilValue = String(form.get('validUntil') ?? '');
		const imageFile = form.get('offerImage');

		if (!name) return fail(400, { message: 'Offer name is required', field: 'name' });
		if (!description)
			return fail(400, { message: 'Description is required', field: 'description' });
		if (!Number.isFinite(originalValue) || originalValue <= 0) {
			return fail(400, {
				message: 'Original value must be greater than 0',
				field: 'originalValue'
			});
		}
		if (!Number.isFinite(price) || price <= 0) {
			return fail(400, { message: 'Price must be greater than 0', field: 'price' });
		}
		if (price >= originalValue) {
			return fail(400, {
				message: 'Discounted price must be less than the original value',
				field: 'price'
			});
		}
		if (!Number.isInteger(quantity) || quantity < 1) {
			return fail(400, { message: 'Quantity must be at least 1', field: 'quantity' });
		}

		const [reserved] = await db
			.select({ count: sql<number>`cast(count(*) as integer)` })
			.from(reservations)
			.where(and(eq(reservations.offerId, offer.id), eq(reservations.status, 'active')));
		if (quantity < (reserved?.count ?? 0)) {
			return fail(400, {
				message: `${reserved?.count} bags are already reserved; the quantity cannot go below that`,
				field: 'quantity'
			});
		}

		if (!TIME_PATTERN.test(pickupTimeFrom)) {
			return fail(400, { message: 'Invalid pickup start time', field: 'pickupTimeFrom' });
		}
		if (!TIME_PATTERN.test(pickupTimeUntil)) {
			return fail(400, { message: 'Invalid pickup end time', field: 'pickupTimeUntil' });
		}
		const fromMinutes = pickupTimeFrom.split(':').reduce((h, m) => Number(h) * 60 + Number(m), 0);
		const untilMinutes = pickupTimeUntil.split(':').reduce((h, m) => Number(h) * 60 + Number(m), 0);
		if (untilMinutes <= fromMinutes) {
			return fail(400, { message: 'Pickup end must be after the start', field: 'pickupTimeUntil' });
		}
		if (untilMinutes - fromMinutes < 30) {
			return fail(400, {
				message: 'Pickup window must be at least 30 minutes',
				field: 'pickupTimeUntil'
			});
		}

		if (locationId) {
			const [location] = await db
				.select({ id: businessLocations.id })
				.from(businessLocations)
				.where(
					and(
						eq(businessLocations.id, locationId),
						eq(businessLocations.businessAccountId, account.id)
					)
				)
				.limit(1);
			if (!location) return fail(400, { message: 'Invalid location', field: 'locationId' });
		}

		let validUntil: Date | null = null;
		if (isRecurring) {
			if (validUntilValue) {
				validUntil = new Date(`${validUntilValue}T23:59:59`);
				if (Number.isNaN(validUntil.getTime())) {
					return fail(400, { message: 'Invalid expiration date', field: 'validUntil' });
				}
				const startOfToday = new Date();
				startOfToday.setHours(0, 0, 0, 0);
				if (validUntil < startOfToday) {
					return fail(400, {
						message: 'Expiration date must be today or in the future',
						field: 'validUntil'
					});
				}
			} else {
				validUntil = new Date();
				validUntil.setDate(validUntil.getDate() + 1);
				validUntil.setHours(23, 59, 59, 999);
			}
		}

		let imageId = offer.imageId;
		if (imageFile instanceof File && imageFile.size > 0) {
			if (!imageFile.type.startsWith('image/')) {
				return fail(400, { message: 'File must be an image', field: 'offerImage' });
			}
			if (imageFile.size > 5 * 1024 * 1024) {
				return fail(400, { message: 'Image size must be less than 5MB', field: 'offerImage' });
			}
			const uploaded = await uploadImageWithPreset(imageFile, 'offerImage');
			if (!uploaded.success) {
				return fail(500, {
					message: uploaded.error || 'Failed to upload offer image',
					field: 'offerImage'
				});
			}
			imageId = randomUUID();
			await db.insert(files).values({
				id: imageId,
				key: uploaded.key,
				fileName: imageFile.name,
				contentType: imageFile.type,
				sizeBytes: imageFile.size,
				uploadedBy: account.id
			});
		}

		try {
			await db
				.update(businessOffers)
				.set({
					name,
					description,
					originalValue,
					price,
					quantity,
					locationId: locationId || null,
					isRecurring,
					isActive,
					pickupTimeFrom: `${pickupTimeFrom}:00`,
					pickupTimeUntil: `${pickupTimeUntil}:00`,
					validUntil,
					imageId
				})
				.where(eq(businessOffers.id, offer.id));
		} catch (e) {
			console.error('Failed to update offer:', e);
			return fail(500, { message: 'Failed to update offer' });
		}

		if (quantity > offer.quantity || (!offer.isActive && isActive)) {
			// More bags (or a reopened offer) means the waiting list should hear.
			notifyWaitlist(offer.id).catch((e) => console.error('Failed to notify the waitlist:', e));
		}

		throw redirect(303, '/offers');
	}
} satisfies Actions;
