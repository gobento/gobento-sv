import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { PaymentHandler } from './handler';
import { db } from '#lib/server/db.js';
import { accounts, businessOffers, payments, reservations } from '#lib/server/schema.js';

async function demoOffer() {
	const [offer] = await db.select().from(businessOffers).limit(1);
	return offer;
}

async function demoUser() {
	const [user] = await db.select().from(accounts).where(eq(accounts.accountType, 'user')).limit(1);
	return user;
}

async function startStarsPayment(stars = 10) {
	const offer = await demoOffer();
	const user = await demoUser();
	const pickupDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
	const result = await PaymentHandler.initiateStarsPayment({
		offerId: offer.id,
		userAccountId: user.id,
		businessAccountId: offer.businessAccountId,
		stars,
		amountUsdt: stars / 50,
		title: offer.name,
		description: 'Pickup tomorrow',
		pickupDate,
		metadata: { pickupDate: pickupDate.toISOString() }
	});
	expect(result.success).toBe(true);
	expect(result.paymentId).toBeTruthy();
	expect(result.invoiceUrl).toContain('t.me');
	return { ...result, offer, user };
}

describe('Telegram Stars payments', () => {
	it('records a pending payment and returns an invoice link', async () => {
		const { paymentId } = await startStarsPayment();
		const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId!));
		expect(payment.paymentMethod).toBe('telegram_stars');
		expect(payment.currency).toBe('XTR');
		expect(payment.status).toBe('processing');
		expect(payment.amount).toBe(10);
	});

	it('completes the payment, creates the reservation and is idempotent', async () => {
		const { paymentId, offer, user } = await startStarsPayment(12);
		const first = await PaymentHandler.completeStarsPayment({
			paymentId: paymentId!,
			userAccountId: user.id,
			chargeId: 'charge-1',
			amount: 12
		});
		expect(first.success).toBe(true);
		expect(first.reservationId).toBeTruthy();

		const [reservation] = await db
			.select()
			.from(reservations)
			.where(eq(reservations.id, first.reservationId!));
		expect(reservation.offerId).toBe(offer.id);
		expect(reservation.userAccountId).toBe(user.id);

		const second = await PaymentHandler.completeStarsPayment({
			paymentId: paymentId!,
			userAccountId: user.id,
			chargeId: 'charge-1',
			amount: 12
		});
		expect(second.success).toBe(true);
		expect(second.alreadyCompleted).toBe(true);
		expect(second.reservationId).toBe(first.reservationId);
	});

	it('refuses an amount that does not match the invoice', async () => {
		const { paymentId, user } = await startStarsPayment(10);
		const result = await PaymentHandler.completeStarsPayment({
			paymentId: paymentId!,
			userAccountId: user.id,
			chargeId: 'charge-2',
			amount: 11
		});
		expect(result.success).toBe(false);
		expect(result.error).toContain('amount');
	});

	it('refuses another account', async () => {
		const { paymentId } = await startStarsPayment();
		const result = await PaymentHandler.completeStarsPayment({
			paymentId: paymentId!,
			userAccountId: 'someone-else',
			chargeId: 'charge-3',
			amount: 10
		});
		expect(result.success).toBe(false);
		expect(result.error).toContain('another account');
	});

	it('reports the status for its owner only', async () => {
		const { paymentId, user } = await startStarsPayment();
		expect(await PaymentHandler.starsPaymentStatus(paymentId!, user.id)).toMatchObject({
			status: 'processing'
		});
		expect(await PaymentHandler.starsPaymentStatus(paymentId!, 'someone-else')).toBeNull();

		await PaymentHandler.completeStarsPayment({
			paymentId: paymentId!,
			chargeId: 'charge-4',
			amount: 10
		});
		const status = await PaymentHandler.starsPaymentStatus(paymentId!, user.id);
		expect(status?.status).toBe('completed');
		expect(status?.reservationId).toBeTruthy();
	});
});
