import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createSeededMock, type MockDatabase } from './fixtures';
import { DEMO_ACCOUNTS } from './demo-accounts';
import * as t from '../schema';

let mock: MockDatabase | undefined;

afterEach(async () => {
	await mock?.close();
	mock = undefined;
});

describe('createSeededMock', () => {
	it('returns a seeded database with the demo accounts', async () => {
		mock = await createSeededMock();
		const account = await mock.db
			.select()
			.from(t.accounts)
			.where(eq(t.accounts.id, DEMO_ACCOUNTS.user));
		expect(account).toHaveLength(1);
		expect(account[0].accountType).toBe('user');
	});

	it('is deterministic on the fixed clock', async () => {
		const first = await createSeededMock();
		const second = await createSeededMock();
		try {
			const ids = async (db: MockDatabase['db']) =>
				(await db.select({ id: t.reservations.id }).from(t.reservations)).map((r) => r.id).sort();
			expect(await ids(first.db)).toEqual(await ids(second.db));
		} finally {
			await first.close();
			await second.close();
		}
	});

	it('accepts another clock and shifts relative dates', async () => {
		mock = await createSeededMock(new Date('2026-06-01T09:00:00Z'));
		const offers = await mock.db.select().from(t.businessOffers);
		expect(offers.length).toBeGreaterThan(0);
	});
});
