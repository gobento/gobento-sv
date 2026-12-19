// src/routes/(dock)/map/+page.server.ts
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db.js';
import {
	businessOffers,
	businessProfiles,
	businessLocations,
	files,
	accounts
} from '#lib/server/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';
import { calculateDistance } from '#lib/util.js';
import { FEE_PERCENTAGE } from '$app/env/private';
import { priceWithMargin } from '#lib/server/payments/currency.js';

export const load: PageServerLoad = async ({ url }) => {
	const lat = url.searchParams.get('lat');
	const lon = url.searchParams.get('lon');
	const typesParam = url.searchParams.get('types');
	const selectedTypes = typesParam ? typesParam.split(',') : [];

	const conditions = [eq(businessOffers.isActive, true)];
	if (selectedTypes.length > 0 && !selectedTypes.includes('all')) {
		conditions.push(
			inArray(
				businessProfiles.businessType,
				selectedTypes as (typeof businessProfiles.businessType.enumValues)[number][]
			)
		);
	}

	// Only the fields the map actually renders: the page is client-rendered and
	// this whole result is serialized into the page payload.
	const offersData = await db
		.select({
			offer: {
				id: businessOffers.id,
				name: businessOffers.name,
				description: businessOffers.description,
				price: businessOffers.price,
				originalValue: businessOffers.originalValue,
				currency: businessOffers.currency,
				isRecurring: businessOffers.isRecurring,
				validUntil: businessOffers.validUntil,
				pickupTimeFrom: businessOffers.pickupTimeFrom,
				pickupTimeUntil: businessOffers.pickupTimeUntil
			},
			business: {
				name: businessProfiles.name,
				businessType: businessProfiles.businessType,
				country: businessProfiles.country
			},
			logo: { id: files.id, key: files.key, fileName: files.fileName },
			location: {
				id: businessLocations.id,
				name: businessLocations.name,
				address: businessLocations.address,
				city: businessLocations.city,
				latitude: businessLocations.latitude,
				longitude: businessLocations.longitude
			}
		})
		.from(businessOffers)
		.innerJoin(accounts, eq(businessOffers.businessAccountId, accounts.id))
		.innerJoin(businessProfiles, eq(accounts.id, businessProfiles.accountId))
		.innerJoin(files, eq(businessProfiles.profilePictureId, files.id))
		.leftJoin(businessLocations, eq(businessOffers.locationId, businessLocations.id))
		.where(and(...conditions));

	// Many offers share a logo file: sign each file once.
	const signedLogos = new Map(
		await Promise.all(
			[...new Set(offersData.map((row) => row.logo.key))].map(
				async (key) => [key, await getSignedDownloadUrl(key)] as const
			)
		)
	);

	const offers = offersData.map((row) => {
		let distance: number | null = null;

		if (lat && lon && row.location) {
			const userLat = parseFloat(lat);
			const userLon = parseFloat(lon);
			distance = calculateDistance(userLat, userLon, row.location.latitude, row.location.longitude);
		}

		const logoUrl = signedLogos.get(row.logo.key)!;

		return {
			id: row.offer.id,
			name: row.offer.name,
			description: row.offer.description,
			price: priceWithMargin(row.offer.price),
			originalValue: row.offer.originalValue,
			currency: row.offer.currency,
			isRecurring: row.offer.isRecurring,
			validUntil: row.offer.validUntil,
			pickupTimeFrom: row.offer.pickupTimeFrom,
			pickupTimeUntil: row.offer.pickupTimeUntil,
			business: {
				name: row.business.name,
				type: row.business.businessType,
				country: row.business.country,
				logo: {
					id: row.logo.id,
					url: logoUrl,
					fileName: row.logo.fileName
				}
			},
			location: row.location
				? {
						id: row.location.id,
						name: row.location.name,
						address: row.location.address,
						city: row.location.city,
						latitude: row.location.latitude,
						longitude: row.location.longitude
					}
				: null,
			distance
		};
	});

	// Sort by distance if coordinates provided
	if (lat && lon) {
		offers.sort((a, b) => {
			if (a.distance === null) return 1;
			if (b.distance === null) return -1;
			return a.distance - b.distance;
		});
	}

	return {
		offers,
		feePercentage: parseFloat(FEE_PERCENTAGE)
	};
};
