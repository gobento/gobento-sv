// src/routes/(public)/api/cron/expire/+server.ts
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { expireStaleRecords } from '#lib/server/expiry.js';
import { notifyWaitlist } from '#lib/server/waitlist.js';

// Dynamic: the (public) group prerenders by default.
export const prerender = false;

/**
 * Daily housekeeping (see vercel.json): pause offers past their last day,
 * close unclaimed reservations, pending invites and abandoned payment
 * intents. Vercel sends `Authorization: Bearer $CRON_SECRET`.
 */
export const GET: RequestHandler = async ({ request }) => {
	const secret = process.env.CRON_SECRET;
	if (!secret) throw error(503, 'CRON_SECRET is not configured');
	if (request.headers.get('authorization') !== `Bearer ${secret}`) {
		throw error(401, 'Invalid cron secret');
	}

	const summary = await expireStaleRecords();
	// A bag that came back is worth a ping: tell the waiting lists.
	const notified = await Promise.all(summary.freedOffers.map((offerId) => notifyWaitlist(offerId)));
	return json({ ...summary, notified: notified.reduce((sum, count) => sum + count, 0) });
};
