// src/lib/server/waitlist.spec.ts
// The waiting list against the seeded in-process database.
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from './db';
import { offerWaitlist } from './schema';
import {
	isOnWaitlist,
	joinWaitlist,
	leaveWaitlist,
	notifyWaitlist,
	waitlistCount
} from './waitlist';
import { DEMO_ACCOUNTS } from './mock/demo-accounts';

const OFFER = 'offer-pastry-bag';

const rowsFor = (accountId: string) =>
	db.select().from(offerWaitlist).where(eq(offerWaitlist.accountId, accountId));

describe('the offer waiting list', () => {
	it('joins once, notifies once, and clears', async () => {
		expect(await isOnWaitlist(OFFER, DEMO_ACCOUNTS.user)).toBe(false);

		expect(await joinWaitlist(OFFER, DEMO_ACCOUNTS.user)).toBe(true);
		// Joining again is a no-op thanks to the unique (offer, account) index.
		expect(await joinWaitlist(OFFER, DEMO_ACCOUNTS.user)).toBe(false);
		expect(await isOnWaitlist(OFFER, DEMO_ACCOUNTS.user)).toBe(true);
		expect(await waitlistCount(OFFER)).toBe(1);
		expect(await rowsFor(DEMO_ACCOUNTS.user)).toHaveLength(1);

		// A freed bag pings everyone waiting and clears the list.
		expect(await notifyWaitlist(OFFER)).toBe(1);
		expect(await waitlistCount(OFFER)).toBe(0);
		expect(await isOnWaitlist(OFFER, DEMO_ACCOUNTS.user)).toBe(false);
		// Nothing left to notify the second time.
		expect(await notifyWaitlist(OFFER)).toBe(0);
	});

	it('leaves the list without touching anyone else', async () => {
		await joinWaitlist(OFFER, DEMO_ACCOUNTS.user);
		await joinWaitlist(OFFER, DEMO_ACCOUNTS.charity);

		expect(await leaveWaitlist(OFFER, DEMO_ACCOUNTS.user)).toBe(true);
		expect(await leaveWaitlist(OFFER, DEMO_ACCOUNTS.user)).toBe(false);
		expect(await waitlistCount(OFFER)).toBe(1);
		expect(await isOnWaitlist(OFFER, DEMO_ACCOUNTS.charity)).toBe(true);
	});
});
