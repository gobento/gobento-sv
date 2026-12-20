// src/lib/server/expiry.spec.ts
// The housekeeping sweep against the seeded in-process database.
import { describe, expect, it } from 'vitest';
import { and, eq, gt } from 'drizzle-orm';
import { db } from './db';
import { businessOffers, payments, reservationInvites, reservations } from './schema';
import { expireStaleRecords } from './expiry';
import { DEMO_ACCOUNTS } from './mock/demo-accounts';

const HOUR = 60 * 60 * 1000;

describe('expireStaleRecords', () => {
	it('closes what is past and leaves what is still to come', async () => {
		const now = new Date();
		const past = new Date(now.getTime() - HOUR);
		const future = new Date(now.getTime() + HOUR);

		// Stale: a live offer past its last day, an unclaimed bag, a pending
		// invite, an abandoned payment intent.
		await db
			.update(businessOffers)
			.set({ isActive: true, validUntil: past })
			.where(eq(businessOffers.id, 'offer-pastry-bag'));
		await db
			.update(reservations)
			.set({ status: 'active', pickupUntil: past })
			.where(eq(reservations.id, 'res-active-today'));
		await db
			.update(payments)
			.set({ status: 'pending', expiresAt: past })
			.where(eq(payments.id, 'pay-failed'));
		await db.insert(reservationInvites).values([
			{
				id: 'invite-stale',
				reservationId: 'res-active-today',
				invitedByAccountId: DEMO_ACCOUNTS.user,
				inviteToken: 'token-stale',
				status: 'pending',
				expiresAt: past
			},
			{
				id: 'invite-fresh',
				reservationId: 'res-active-tomorrow',
				invitedByAccountId: DEMO_ACCOUNTS.user,
				inviteToken: 'token-fresh',
				status: 'pending',
				expiresAt: future
			}
		]);
		// Fresh: a bag whose window is still open must survive the sweep.
		await db
			.update(reservations)
			.set({ status: 'active', pickupUntil: future })
			.where(eq(reservations.id, 'res-active-tomorrow'));

		const summary = await expireStaleRecords(now);
		expect(summary.offers).toBeGreaterThanOrEqual(1);
		expect(summary.reservations).toBeGreaterThanOrEqual(1);
		expect(summary.invites).toBe(1);
		expect(summary.payments).toBe(1);

		const [staleOffer] = await db
			.select({ active: businessOffers.isActive })
			.from(businessOffers)
			.where(eq(businessOffers.id, 'offer-pastry-bag'));
		expect(staleOffer.active).toBe(false);

		const [staleReservation] = await db
			.select({ status: reservations.status })
			.from(reservations)
			.where(eq(reservations.id, 'res-active-today'));
		expect(staleReservation.status).toBe('expired');

		const [stalePayment] = await db
			.select({ status: payments.status, error: payments.errorMessage })
			.from(payments)
			.where(eq(payments.id, 'pay-failed'));
		expect(stalePayment.status).toBe('failed');
		expect(stalePayment.error).toContain('expired');

		const openInvites = await db
			.select({ id: reservationInvites.id })
			.from(reservationInvites)
			.where(and(eq(reservationInvites.status, 'pending')));
		expect(openInvites.map((row) => row.id)).toContain('invite-fresh');

		const openReservations = await db
			.select({ id: reservations.id })
			.from(reservations)
			.where(and(eq(reservations.status, 'active'), gt(reservations.pickupUntil, now)));
		expect(openReservations.map((row) => row.id)).toContain('res-active-tomorrow');

		// Running it again proves the sweep is idempotent: nothing stale is left.
		expect(await expireStaleRecords(now)).toEqual({
			offers: 0,
			reservations: 0,
			invites: 0,
			payments: 0,
			freedOffers: []
		});
	});
});
