// src/routes/(authorized)/api/payments/telegram/+server.ts
import { error, json } from '@sveltejs/kit';
import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from './$types';
import { TELEGRAM_STARS_WEBHOOK_SECRET } from '$app/env/private';
import { PaymentHandler } from '#lib/server/payments/handler.js';
import { STARS_CURRENCY } from '#lib/server/telegram/stars.js';

/** Constant-time comparison of the shared secret the bot sends. */
function authorized(header: string | null): boolean {
	const secret = TELEGRAM_STARS_WEBHOOK_SECRET;
	if (!secret || !header) return false;
	const given = Buffer.from(header);
	const expected = Buffer.from(secret);
	return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * POST /api/payments/telegram
 * Called by the Telegram bot after a successful Stars payment.
 */
export const POST: RequestHandler = async ({ request }) => {
	if (!authorized(request.headers.get('x-telegram-payment-secret'))) {
		throw error(401, 'Invalid payment secret');
	}

	const body = (await request.json().catch(() => null)) as {
		paymentId?: unknown;
		userAccountId?: unknown;
		chargeId?: unknown;
		amount?: unknown;
		currency?: unknown;
	} | null;

	if (
		!body ||
		typeof body.paymentId !== 'string' ||
		typeof body.chargeId !== 'string' ||
		typeof body.amount !== 'number' ||
		body.currency !== STARS_CURRENCY
	) {
		throw error(400, 'Invalid Stars payment');
	}

	const result = await PaymentHandler.completeStarsPayment({
		paymentId: body.paymentId,
		userAccountId: typeof body.userAccountId === 'string' ? body.userAccountId : undefined,
		chargeId: body.chargeId,
		amount: body.amount
	});

	if (!result.success) {
		// A mismatch is a client error, a database failure is ours.
		throw error(result.error === 'Payment not found' ? 404 : 409, result.error ?? 'Payment failed');
	}

	return json(result);
};
