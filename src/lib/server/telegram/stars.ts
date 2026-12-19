// src/lib/server/telegram/stars.ts
/**
 * Telegram Stars payments.
 *
 * The web app creates an invoice link through the Bot API (currency XTR,
 * provider token not needed for Stars). The bot that owns the token then gets
 * the checkout from Telegram, and forwards the successful charge to
 * `/api/payments/telegram`, which completes the payment here.
 *
 * The payload format `gobento:<paymentId>:<userAccountId>` is shared with
 * `bot/bot/stars.py`; keep the two in sync.
 */
import { STARS_PER_USDT, TELEGRAM_STARS_BOT_TOKEN } from '$app/env/private';
import { mockableFetch } from '#lib/server/mock/index.js';

export const STARS_CURRENCY = 'XTR';
const API = 'https://api.telegram.org';

export interface StarsCheckout {
	paymentId: string;
	userAccountId: string;
}

/** Whether the deployment has a bot token for Stars. */
export function starsEnabled(): boolean {
	return TELEGRAM_STARS_BOT_TOKEN !== '';
}

export function starsPayload(paymentId: string, userAccountId: string): string {
	return `gobento:${paymentId}:${userAccountId}`;
}

export function parseStarsPayload(payload: string | null | undefined): StarsCheckout | null {
	const parts = (payload ?? '').split(':');
	if (parts.length !== 3 || parts[0] !== 'gobento' || !parts[1]) return null;
	return { paymentId: parts[1], userAccountId: parts[2] };
}

/** Telegram sells Stars; one USDT is worth `STARS_PER_USDT` by default. */
export function usdtToStars(amountUsdt: number): number {
	const rate = Number(STARS_PER_USDT) || 50;
	return Math.max(1, Math.ceil(amountUsdt * rate));
}

export interface InvoiceParams {
	title: string;
	description: string;
	paymentId: string;
	userAccountId: string;
	stars: number;
}

/**
 * Ask the Bot API for an invoice link the customer can open in Telegram.
 * Errors are returned, never thrown, so checkout can show a message.
 */
export async function createStarsInvoice(
	params: InvoiceParams
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
	if (!starsEnabled()) {
		return { ok: false, error: 'Telegram Stars is not configured' };
	}

	const payload = starsPayload(params.paymentId, params.userAccountId);
	try {
		const response = await mockableFetch(
			`${API}/bot${TELEGRAM_STARS_BOT_TOKEN}/createInvoiceLink`,
			{
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					title: params.title,
					description: params.description.slice(0, 255),
					payload,
					currency: STARS_CURRENCY,
					prices: [{ label: params.title, amount: params.stars }]
				}),
				signal: AbortSignal.timeout(5000)
			}
		);
		const body = (await response.json()) as {
			ok?: boolean;
			result?: unknown;
			description?: string;
		};
		if (!body.ok || typeof body.result !== 'string') {
			return { ok: false, error: body.description ?? 'Telegram refused the invoice' };
		}
		return { ok: true, url: body.result };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : 'Could not reach Telegram'
		};
	}
}
