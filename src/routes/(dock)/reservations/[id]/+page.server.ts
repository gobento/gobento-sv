import { db } from '#lib/server/db.js';
import {
	reservations,
	businessOffers,
	businessLocations,
	businessProfiles,
	reservationInvites,
	files
} from '#lib/server/schema.js';
import { alias } from 'drizzle-orm/pg-core';

import { eq, and, or } from 'drizzle-orm';
import { error, fail, redirect } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { getSignedDownloadUrl } from '#lib/server/backblaze.js';
import { priceWithMargin } from '#lib/server/payments/currency.js';
import { getReservationReceipt } from '#lib/server/pdf/getReservationReceipt.js';
import {
	canReviewReservation,
	createOfferReview,
	reviewForReservation
} from '#lib/server/reviews.js';

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const account = locals.account!;
	const inviteToken = url.searchParams.get('invite');

	if (account.accountType !== 'user' && account.accountType !== 'charity') {
		throw error(403, 'Only user and charity accounts can access reservations');
	}

	const reservationId = params.id;
	const locationFiles = alias(files, 'locationFiles');
	const inviteByToken = inviteToken
		? db
				.select()
				.from(reservationInvites)
				.where(
					and(
						eq(reservationInvites.reservationId, reservationId),
						eq(reservationInvites.inviteToken, inviteToken)
					)
				)
		: null;

	// The reservation, its invites and the invite from the URL are independent reads.
	const [reservationRows, invites, inviteRows] = await Promise.all([
		db
			.select({
				reservation: {
					id: reservations.id,
					userAccountId: reservations.userAccountId,
					status: reservations.status,
					pickupFrom: reservations.pickupFrom,
					pickupUntil: reservations.pickupUntil,
					reservedAt: reservations.reservedAt,
					claimedAt: reservations.claimedAt,
					completedAt: reservations.completedAt,
					claimedBy: reservations.claimedBy,
					claimToken: reservations.claimToken,
					notes: reservations.notes
				},
				offer: {
					id: businessOffers.id,
					name: businessOffers.name,
					description: businessOffers.description,
					price: businessOffers.price,
					currency: businessOffers.currency
				},
				location: {
					id: businessLocations.id,
					name: businessLocations.name,
					address: businessLocations.address,
					city: businessLocations.city,
					zipCode: businessLocations.zipCode,
					latitude: businessLocations.latitude,
					longitude: businessLocations.longitude
				},
				business: {
					accountId: businessProfiles.accountId,
					name: businessProfiles.name
				},
				businessLogoKey: files.key,
				locationImageKey: locationFiles.key
			})
			.from(reservations)
			.innerJoin(businessOffers, eq(reservations.offerId, businessOffers.id))
			.leftJoin(businessLocations, eq(businessOffers.locationId, businessLocations.id))
			.innerJoin(businessProfiles, eq(businessOffers.businessAccountId, businessProfiles.accountId))
			.leftJoin(files, eq(businessProfiles.profilePictureId, files.id))
			.leftJoin(locationFiles, eq(businessLocations.imageId, locationFiles.id))
			.where(eq(reservations.id, reservationId)),
		db.select().from(reservationInvites).where(eq(reservationInvites.reservationId, reservationId)),
		inviteByToken ?? []
	]);

	const [reservation] = reservationRows;

	if (!reservation) {
		error(404, 'Reservation not found');
	}

	// Check if user is the owner
	const isOwner = reservation.reservation.userAccountId === account.id;

	// Check if user has an accepted invite
	const userInvite = invites.find(
		(inv) => inv.invitedAccountId === account.id && inv.status === 'accepted'
	);

	// Handle invite token in URL - just load the invite, don't auto-accept.
	// Anything that keeps a guest from using the link is explained on /invite/[token].
	let pendingInviteForUser = null;
	let ownLinkOpened: { accepted: boolean } | null = null;
	if (inviteToken) {
		const [foundInvite] = inviteRows;

		if (isOwner) {
			// The sharer opened their own link, e.g. to take the bag back.
			if (foundInvite && (foundInvite.status === 'pending' || foundInvite.status === 'accepted')) {
				ownLinkOpened = { accepted: foundInvite.status === 'accepted' };
			}
		} else if (!foundInvite) {
			if (!userInvite) redirect(303, `/invite/${encodeURIComponent(inviteToken)}`);
		} else if (new Date() > new Date(foundInvite.expiresAt)) {
			if (foundInvite.status === 'pending') {
				await db
					.update(reservationInvites)
					.set({ status: 'expired' })
					.where(eq(reservationInvites.id, foundInvite.id));
			}
			if (!userInvite) redirect(303, `/invite/${encodeURIComponent(inviteToken)}`);
		} else if (foundInvite.status === 'pending') {
			if (reservation.reservation.status !== 'active') {
				redirect(303, `/invite/${encodeURIComponent(inviteToken)}`);
			}
			pendingInviteForUser = foundInvite;
		} else if (foundInvite.invitedAccountId !== account.id) {
			// Accepted by someone else, declined or expired.
			redirect(303, `/invite/${encodeURIComponent(inviteToken)}`);
		}
	}

	// Check if user has access
	if (!isOwner && !userInvite && !pendingInviteForUser) {
		error(403, 'You do not have access to this reservation');
	}

	// Check if expired
	const now = new Date();
	const isExpired = now > new Date(reservation.reservation.pickupUntil);

	if (isExpired && reservation.reservation.status === 'active') {
		await db
			.update(reservations)
			.set({ status: 'expired' })
			.where(eq(reservations.id, reservationId));

		reservation.reservation.status = 'expired';
	}

	// A logo can also be reused as a location image: sign each distinct file once.
	const imageKeys = new Set<string>();
	if (reservation.businessLogoKey) imageKeys.add(reservation.businessLogoKey);
	if (reservation.locationImageKey) imageKeys.add(reservation.locationImageKey);
	const signed = new Map(
		await Promise.all(
			[...imageKeys].map(async (key) => [key, await getSignedDownloadUrl(key)] as const)
		)
	);
	const urlFor = (key: string | null) => (key ? (signed.get(key) ?? null) : null);
	const logoUrl = urlFor(reservation.businessLogoKey);
	const imageUrl = urlFor(reservation.locationImageKey);

	const { userAccountId, claimToken, claimedBy, ...details } = reservation.reservation;
	const canCollect = isOwner || !!userInvite;
	const isCharity = account.accountType === 'charity';

	// Only the owner manages the invite; everyone else just learns whether one is out.
	const activeInvite = invites.find((inv) => inv.status === 'accepted' || inv.status === 'pending');

	// The collector can rate the bag once it is collected - and only once.
	const [canReview, existingReview] = isOwner
		? await Promise.all([
				canReviewReservation(reservationId, account.id),
				reviewForReservation(reservationId)
			])
		: [false, null];

	return {
		serverNow: Date.now(),
		reservation: {
			...details,
			// The pickup code is for whoever may collect, not for someone still deciding on an invite.
			claimToken: canCollect ? claimToken : null,
			collectedByFriend: isOwner && !!claimedBy && claimedBy !== userAccountId
		},
		offer: {
			...reservation.offer,
			price: isOwner && !isCharity ? priceWithMargin(reservation.offer.price) : null
		},
		location: reservation.location ? { ...reservation.location, imageUrl } : null,
		business: { ...reservation.business, logoUrl },
		invite:
			isOwner && activeInvite
				? {
						status: activeInvite.status as 'pending' | 'accepted',
						token: activeInvite.status === 'pending' ? activeInvite.inviteToken : null
					}
				: null,
		isOwner,
		canCollect,
		canDownloadReceipt: isOwner && !isCharity,
		hasPendingInvite: !!pendingInviteForUser,
		ownLinkOpened,
		canReview,
		review: existingReview
	};
};

export const actions: Actions = {
	/** Rate a collected bag; the service re-checks ownership and pickup state. */
	submitReview: async ({ params, locals, request }) => {
		const account = locals.account!;
		const form = await request.formData();
		const result = await createOfferReview({
			reservationId: params.id,
			accountId: account.id,
			rating: Number(form.get('rating')),
			comment: String(form.get('comment') ?? '')
		});
		if (!result.ok) return fail(400, { review: { error: result.error } });
		return { review: { success: true } };
	},

	downloadReceipt: async ({ params, locals }) => {
		const session = locals.session;
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const result = await getReservationReceipt(params.id, session.accountId);

		if (!result.ok) {
			return fail(result.status, { error: result.message });
		}

		return {
			success: true,
			receipt: { base64: result.base64, filename: result.filename }
		};
	},

	claimReservation: async ({ params, locals }) => {
		const session = locals.session;
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const reservationId = params.id;

		const [reservation] = await db
			.select()
			.from(reservations)
			.where(eq(reservations.id, reservationId));

		if (!reservation) {
			return fail(404, { error: 'Reservation not found' });
		}

		// Check if user owns this reservation OR has accepted invite
		const isOwner = reservation.userAccountId === session.accountId;

		let hasAccess = isOwner;
		if (!isOwner) {
			const [userInvite] = await db
				.select()
				.from(reservationInvites)
				.where(
					and(
						eq(reservationInvites.reservationId, reservationId),
						eq(reservationInvites.invitedAccountId, session.accountId),
						eq(reservationInvites.status, 'accepted')
					)
				);
			hasAccess = !!userInvite;
		}

		if (!hasAccess) {
			return fail(403, { error: 'You do not have access to this reservation' });
		}

		if (reservation.status === 'claimed') {
			return fail(400, { error: 'Reservation already claimed' });
		}

		if (reservation.status === 'expired') {
			return fail(400, { error: 'Reservation has expired' });
		}

		if (reservation.status !== 'active') {
			return fail(400, { error: 'Reservation is not active' });
		}

		// Update reservation to claimed
		await db
			.update(reservations)
			.set({
				status: 'claimed',
				claimedAt: new Date(),
				claimedBy: session.accountId
			})
			.where(eq(reservations.id, reservationId));

		return { success: true, message: 'Reservation claimed successfully' };
	},

	createInvite: async ({ params, locals, url }) => {
		const session = locals.session;
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const reservationId = params.id;

		const [reservation] = await db
			.select()
			.from(reservations)
			.where(eq(reservations.id, reservationId));

		if (!reservation) {
			return fail(404, { error: 'Reservation not found' });
		}

		if (reservation.userAccountId !== session.accountId) {
			return fail(403, { error: 'You do not own this reservation' });
		}

		if (reservation.status !== 'active') {
			return fail(400, { error: 'Cannot create invite for non-active reservations' });
		}

		// Check if there's already a pending or accepted invite
		const existingInvites = await db
			.select()
			.from(reservationInvites)
			.where(
				and(
					eq(reservationInvites.reservationId, reservationId),
					or(eq(reservationInvites.status, 'pending'), eq(reservationInvites.status, 'accepted'))
				)
			);

		if (existingInvites.length > 0) {
			return fail(400, { error: 'An invite already exists for this reservation' });
		}

		// Create invite with shareable link
		const inviteToken = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');
		const expiresAt = new Date(reservation.pickupUntil);

		await db.insert(reservationInvites).values({
			id: crypto.randomUUID(),
			reservationId,
			invitedByAccountId: session.accountId,
			invitedAccountId: null, // Will be set when someone accepts
			inviteToken,
			status: 'pending',
			expiresAt
		});

		const origin = url.origin;
		const inviteLink = `${origin}/reservations/${reservationId}?invite=${inviteToken}`;

		return {
			success: true,
			message: 'Invite created successfully',
			inviteLink
		};
	},

	cancelInvite: async ({ params, locals }) => {
		const session = locals.session;
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const reservationId = params.id;

		const [reservation] = await db
			.select()
			.from(reservations)
			.where(eq(reservations.id, reservationId));

		if (!reservation) {
			return fail(404, { error: 'Reservation not found' });
		}

		if (reservation.userAccountId !== session.accountId) {
			return fail(403, { error: 'You do not own this reservation' });
		}

		// Delete all pending AND accepted invites (owner reclaims ability to collect)
		await db
			.delete(reservationInvites)
			.where(
				and(
					eq(reservationInvites.reservationId, reservationId),
					or(eq(reservationInvites.status, 'pending'), eq(reservationInvites.status, 'accepted'))
				)
			);

		return { success: true, message: 'Invite cancelled successfully' };
	},

	acceptInvite: async ({ params, locals, url }) => {
		const session = locals.session;
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const reservationId = params.id;
		const inviteToken = url.searchParams.get('invite');

		if (!inviteToken) {
			return fail(400, { error: 'Invite token is required' });
		}

		// Find the invite by token
		const [invite] = await db
			.select()
			.from(reservationInvites)
			.where(
				and(
					eq(reservationInvites.reservationId, reservationId),
					eq(reservationInvites.inviteToken, inviteToken),
					eq(reservationInvites.status, 'pending')
				)
			);

		if (!invite) {
			return fail(404, { error: 'Invite not found or already used' });
		}

		if (new Date() > new Date(invite.expiresAt)) {
			await db
				.update(reservationInvites)
				.set({ status: 'expired' })
				.where(eq(reservationInvites.id, invite.id));

			return fail(400, { error: 'Invite has expired' });
		}

		// Check if the user is the owner (can't accept your own invite)
		const [reservation] = await db
			.select()
			.from(reservations)
			.where(eq(reservations.id, reservationId));

		if (reservation?.userAccountId === session.accountId) {
			return fail(400, { error: 'You cannot accept your own invitation' });
		}

		// Accept the invite
		await db
			.update(reservationInvites)
			.set({
				status: 'accepted',
				invitedAccountId: session.accountId,
				acceptedAt: new Date()
			})
			.where(eq(reservationInvites.id, invite.id));

		return { success: true, message: 'Invite accepted successfully', inviteAccepted: true };
	},

	declineInvite: async ({ params, locals, url }) => {
		const session = locals.session;
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const reservationId = params.id;
		const inviteToken = url.searchParams.get('invite');

		if (!inviteToken) {
			return fail(400, { error: 'Invite token is required' });
		}

		// Find the invite by token
		const [invite] = await db
			.select()
			.from(reservationInvites)
			.where(
				and(
					eq(reservationInvites.reservationId, reservationId),
					eq(reservationInvites.inviteToken, inviteToken),
					eq(reservationInvites.status, 'pending')
				)
			);

		if (!invite) {
			return fail(404, { error: 'Invite not found' });
		}

		// Decline the invite
		await db
			.update(reservationInvites)
			.set({ status: 'declined' })
			.where(eq(reservationInvites.id, invite.id));

		// The invite no longer grants access to this reservation, so leave the page.
		redirect(303, '/reservations');
	}
};
