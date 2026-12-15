// src/routes/(dock)/favorites/+page.server.ts
import { db } from '#lib/server/db.js';
import {
	favoriteLocations,
	businessLocations,
	businessProfiles,
	businessOffers,
	files
} from '#lib/server/schema.js';
import { eq, and, count, inArray } from 'drizzle-orm';
import { error, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';

export const load: PageServerLoad = async ({ locals }) => {
	const account = locals.account!;

	if (account.accountType !== 'user') {
		throw error(403, 'Only users can view favorites');
	}

	// Fetch all favorite locations with business info
	const favorites = await db
		.select({
			locationId: favoriteLocations.locationId,
			favoritedAt: favoriteLocations.createdAt,
			location: businessLocations,
			businessName: businessProfiles.name,
			businessLogo: files
		})
		.from(favoriteLocations)
		.where(eq(favoriteLocations.accountId, account.id))
		.innerJoin(businessLocations, eq(favoriteLocations.locationId, businessLocations.id))
		.innerJoin(
			businessProfiles,
			eq(businessLocations.businessAccountId, businessProfiles.accountId)
		)
		.leftJoin(files, eq(businessProfiles.profilePictureId, files.id))
		.orderBy(favoriteLocations.createdAt);

	// Fetch location images for all favorites
	const locationIds = favorites.map((f) => f.locationId);
	const locationImages =
		locationIds.length > 0
			? await db
					.select({
						locationId: businessLocations.id,
						image: files
					})
					.from(businessLocations)
					.innerJoin(files, eq(businessLocations.imageId, files.id))
					.where(inArray(businessLocations.id, locationIds))
			: [];

	// Create a map of location images with signed URLs
	const imageEntries = await Promise.all(
		locationImages.map(async (img) => {
			const url = await getSignedDownloadUrl(img.image.key);
			return [img.locationId, url] as const;
		})
	);
	const imageMap = new Map(imageEntries);

	// Fetch offer counts for all favorite locations in one query
	const offerCountRows =
		locationIds.length > 0
			? await db
					.select({ locationId: businessOffers.locationId, count: count() })
					.from(businessOffers)
					.where(inArray(businessOffers.locationId, locationIds))
					.groupBy(businessOffers.locationId)
			: [];

	const offerCountMap = new Map(offerCountRows.map((row) => [row.locationId, row.count]));

	// Many favorites can share a business logo: sign each file once.
	const logoKeys = new Set(
		favorites.flatMap((fav) => (fav.businessLogo ? [fav.businessLogo.key] : []))
	);
	const signedLogos = new Map(
		await Promise.all(
			[...logoKeys].map(async (key) => [key, await getSignedDownloadUrl(key)] as const)
		)
	);

	return {
		favorites: favorites.map((fav) => {
			const logoUrl = fav.businessLogo ? (signedLogos.get(fav.businessLogo.key) ?? null) : null;

			return {
				...fav,
				locationImage: imageMap.get(fav.locationId) || null,
				offerCount: offerCountMap.get(fav.locationId) || 0,
				business: {
					logo: logoUrl ? { url: logoUrl } : null
				}
			};
		})
	};
};

export const actions: Actions = {
	removeFavorite: async ({ request, locals }) => {
		const account = locals.account!;
		if (account.accountType !== 'user') {
			return fail(403, { error: 'Only users can remove favorites' });
		}

		const formData = await request.formData();
		const locationId = formData.get('locationId') as string;

		if (!locationId) {
			return fail(400, { error: 'Location ID required' });
		}

		try {
			await db
				.delete(favoriteLocations)
				.where(
					and(
						eq(favoriteLocations.accountId, account.id),
						eq(favoriteLocations.locationId, locationId)
					)
				);

			return { success: true };
		} catch (err) {
			console.error('Error removing favorite:', err);
			return fail(500, { error: 'Failed to remove favorite' });
		}
	}
};
