// src/routes/(dock)/profile/+page.server.ts
import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { PUBLIC_TELEGRAM_LOGIN_BOT } from '$app/env/public';
import { db } from '#lib/server/db.js';
import {
	accounts,
	businessProfiles,
	charityProfiles,
	userProfiles,
	files,
	businessWallets,
	businessLocations,
	employees,
	favoriteLocations,
	offerReviews,
	recurringGifts,
	pickupRequests,
	reservations,
	businessOffers
} from '#lib/server/schema.js';
import { eq, and, inArray, sql } from 'drizzle-orm';

// Approximate environmental impact per rescued meal (kept in sync with /impact)
const CO2_PER_MEAL = 1.25; // kg
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';

const TELEGRAM_PLACEHOLDER = '@telegram.invalid';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	const accountId = locals.account!.id;
	const accountType = locals.account!.accountType;

	const accountResult = await db.select().from(accounts).where(eq(accounts.id, accountId)).limit(1);

	if (!accountResult[0]) {
		throw error(404, 'Account not found');
	}

	const account = accountResult[0];
	let profile:
		| typeof businessProfiles.$inferSelect
		| typeof charityProfiles.$inferSelect
		| typeof userProfiles.$inferSelect
		| null = null;
	let profilePictureUrl = null;
	let wallet = null;
	let userImpact = null;
	// Small counters that make the profile an overview instead of a dead end.
	let orgStats: { activeOffers: number; locations: number; team: number } | null = null;
	let charityStats: { collected: number; activeGifts: number } | null = null;

	// Load profile data based on account type
	if (accountType === 'business') {
		const [businessResult, walletResult, [activeOfferCount], [locationCount], [teamCount]] =
			await Promise.all([
				db
					.select()
					.from(businessProfiles)
					.where(eq(businessProfiles.accountId, accountId))
					.limit(1),
				// Load wallet configuration for business accounts
				db.select().from(businessWallets).where(eq(businessWallets.accountId, accountId)).limit(1),
				db
					.select({ count: sql<number>`count(*)::int` })
					.from(businessOffers)
					.where(
						and(eq(businessOffers.businessAccountId, accountId), eq(businessOffers.isActive, true))
					),
				db
					.select({ count: sql<number>`count(*)::int` })
					.from(businessLocations)
					.where(eq(businessLocations.businessAccountId, accountId)),
				db
					.select({ count: sql<number>`count(*)::int` })
					.from(employees)
					.where(eq(employees.employerAccountId, accountId))
			]);
		orgStats = {
			activeOffers: activeOfferCount?.count ?? 0,
			locations: locationCount?.count ?? 0,
			team: teamCount?.count ?? 0
		};

		if (businessResult[0]) {
			profile = businessResult[0];

			// Get signed URL for profile picture
			const fileResult = await db
				.select()
				.from(files)
				.where(eq(files.id, businessResult[0].profilePictureId))
				.limit(1);

			if (fileResult[0]) {
				profilePictureUrl = await getSignedDownloadUrl(fileResult[0].key);
			}
		}

		if (walletResult[0]) {
			wallet = walletResult[0];
		}
	} else if (accountType === 'charity') {
		const [charityResult, [collectedCount], [giftCount]] = await Promise.all([
			db.select().from(charityProfiles).where(eq(charityProfiles.accountId, accountId)).limit(1),
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(pickupRequests)
				.where(
					and(
						eq(pickupRequests.charityAccountId, accountId),
						eq(pickupRequests.status, 'completed')
					)
				),
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(recurringGifts)
				.where(
					and(eq(recurringGifts.charityAccountId, accountId), eq(recurringGifts.status, 'active'))
				)
		]);
		charityStats = {
			collected: collectedCount?.count ?? 0,
			activeGifts: giftCount?.count ?? 0
		};

		if (charityResult[0]) {
			profile = charityResult[0];

			// Get signed URL for profile picture
			const fileResult = await db
				.select()
				.from(files)
				.where(eq(files.id, charityResult[0].profilePictureId))
				.limit(1);

			if (fileResult[0]) {
				profilePictureUrl = await getSignedDownloadUrl(fileResult[0].key);
			}
		}
	} else if (accountType === 'user') {
		// Load user profile with payment preferences, plus the impact summary
		const [
			userResult,
			claimed,
			receiptCountResult,
			activeCountResult,
			[favoriteCount],
			[reviewCount]
		] = await Promise.all([
			db.select().from(userProfiles).where(eq(userProfiles.accountId, accountId)).limit(1),
			// Compact impact summary from claimed reservations
			db
				.select({
					originalValue: businessOffers.originalValue,
					price: businessOffers.price,
					currency: businessOffers.currency
				})
				.from(reservations)
				.innerJoin(businessOffers, eq(reservations.offerId, businessOffers.id))
				.where(and(eq(reservations.userAccountId, accountId), eq(reservations.status, 'claimed'))),
			// Receipts are available for claimed/completed reservations; active ones are upcoming pickups
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(reservations)
				.where(
					and(
						eq(reservations.userAccountId, accountId),
						inArray(reservations.status, ['claimed', 'completed'])
					)
				),
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(reservations)
				.where(and(eq(reservations.userAccountId, accountId), eq(reservations.status, 'active'))),
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(favoriteLocations)
				.where(eq(favoriteLocations.accountId, accountId)),
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(offerReviews)
				.where(eq(offerReviews.userAccountId, accountId))
		]);

		if (userResult[0]) {
			profile = userResult[0];
		}

		const mealsRescued = claimed.length;
		const moneySaved = claimed.reduce((sum, r) => sum + (r.originalValue - r.price), 0);

		userImpact = {
			mealsRescued,
			moneySaved: Math.round(moneySaved * 100) / 100,
			co2Saved: Math.round(mealsRescued * CO2_PER_MEAL * 10) / 10,
			currency: claimed[0]?.currency || 'EUR',
			receiptCount: receiptCountResult[0]?.count ?? 0,
			activeReservations: activeCountResult[0]?.count ?? 0,
			favorites: favoriteCount?.count ?? 0,
			reviewsWritten: reviewCount?.count ?? 0
		};
	}
	// Admin accounts don't have additional profile data

	// One-time nonce for connecting Telegram from this page (checked in the callback).
	let telegram = null;
	if (PUBLIC_TELEGRAM_LOGIN_BOT) {
		const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64url');
		if (!account.telegramId) {
			cookies.set('tg_link', nonce, {
				path: '/auth/callback/telegram',
				httpOnly: true,
				secure: import.meta.env.PROD,
				sameSite: 'lax',
				maxAge: 60 * 30
			});
		}
		telegram = {
			bot: PUBLIC_TELEGRAM_LOGIN_BOT,
			connected: !!account.telegramId,
			linkUrl: `/auth/callback/telegram?link=${nonce}`,
			// Accounts created through Telegram have no other way to sign in.
			canDisconnect: !account.email.endsWith(TELEGRAM_PLACEHOLDER)
		};
	}

	return {
		telegram,
		account,
		profile,
		profilePictureUrl,
		wallet,
		userImpact,
		orgStats,
		charityStats
	};
};

export const actions: Actions = {
	disconnectTelegram: async ({ locals }) => {
		const account = locals.account!;
		if (account.email.endsWith(TELEGRAM_PLACEHOLDER)) {
			return fail(400, {
				telegram: { error: 'Telegram is the only way to sign in to this account.' }
			});
		}
		await db.update(accounts).set({ telegramId: null }).where(eq(accounts.id, account.id));
		return { telegram: { disconnected: true } };
	}
};
