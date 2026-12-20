// src/routes/(dock)/locations/+page.server.ts
import { db } from '#lib/server/db.js';
import { businessLocations, businessOffers, files } from '#lib/server/schema.js';
import { eq, sql } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';

export const load: PageServerLoad = async ({ locals }) => {
	const account = locals.account!;

	if (account.accountType !== 'business') {
		throw error(403, 'Only business accounts can access locations');
	}

	// Fetch all locations for this business with their images, and the offer
	// counts per location. Both read the same account, so run them together.
	const [locations, offerCounts] = await Promise.all([
		db
			.select({
				id: businessLocations.id,
				name: businessLocations.name,
				address: businessLocations.address,
				city: businessLocations.city,
				province: businessLocations.province,
				zipCode: businessLocations.zipCode,
				country: businessLocations.country,
				latitude: businessLocations.latitude,
				longitude: businessLocations.longitude,
				imageId: businessLocations.imageId,
				openingHours: businessLocations.openingHours,
				createdAt: businessLocations.createdAt,
				image: files
			})
			.from(businessLocations)
			.leftJoin(files, eq(businessLocations.imageId, files.id))
			.where(eq(businessLocations.businessAccountId, account.id))
			.orderBy(businessLocations.createdAt),
		db
			.select({
				locationId: businessOffers.locationId,
				count: sql<number>`count(*)::int`
			})
			.from(businessOffers)
			.where(eq(businessOffers.businessAccountId, account.id))
			.groupBy(businessOffers.locationId)
	]);

	// Create a map of location-specific offers
	const offerCountMap = new Map<string, number>();
	let allLocationsOfferCount = 0;

	for (const item of offerCounts) {
		if (item.locationId === null) {
			allLocationsOfferCount = item.count;
		} else {
			offerCountMap.set(item.locationId, item.count);
		}
	}

	// Locations can share an image file: sign each distinct key once.
	const imageKeys = [...new Set(locations.flatMap((loc) => (loc.image ? [loc.image.key] : [])))];
	const signed = new Map(
		await Promise.all(imageKeys.map(async (key) => [key, await getSignedDownloadUrl(key)] as const))
	);

	// Add offer counts and signed image URLs to locations
	const locationsWithOffers = locations.map((loc) => ({
		id: loc.id,
		name: loc.name,
		address: loc.address,
		city: loc.city,
		province: loc.province,
		zipCode: loc.zipCode,
		country: loc.country,
		latitude: loc.latitude,
		longitude: loc.longitude,
		imageId: loc.imageId,
		openingHours: loc.openingHours,
		createdAt: loc.createdAt,
		imageUrl: loc.image ? (signed.get(loc.image.key) ?? null) : null,
		offerCount: (offerCountMap.get(loc.id) || 0) + allLocationsOfferCount
	}));

	return {
		locations: locationsWithOffers,
		allLocationsOfferCount
	};
};
