import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { inviteCard } from '#lib/server/og/invite.js';
import { renderInviteImage } from '#lib/server/og/inviteImage.js';

/** Rendering the PNG (satori + sharp) is expensive, so keep recent results. */
const imageCache = new Map<string, { at: number; png: Uint8Array }>();
const CACHE_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 200;

/** Link-preview image for a pickup invite; the default card once the invite is no longer open. */
export const GET: RequestHandler = async ({ params }) => {
	const card = await inviteCard(params.token);
	if (!card) redirect(302, '/og.png');

	let cached = imageCache.get(params.token);
	if (!cached || Date.now() - cached.at > CACHE_MS) {
		const png = await renderInviteImage(card);
		if (imageCache.size >= MAX_ENTRIES) {
			imageCache.delete(imageCache.keys().next().value!);
		}
		cached = { at: Date.now(), png };
		imageCache.set(params.token, cached);
	}

	return new Response(new Uint8Array(cached.png), {
		headers: {
			'content-type': 'image/png',
			// Previews are cached by the chat apps anyway; an hour keeps us cheap.
			'cache-control': 'public, max-age=3600'
		}
	});
};
