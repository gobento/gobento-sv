// src/routes/(public)/api/cron/expire/+server.ts
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { expireStaleRecords } from '#lib/server/expiry.js';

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
	return json(summary);
};
