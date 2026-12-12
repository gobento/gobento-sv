import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createMockDatabase, type MockDatabase } from './database';

let mock: MockDatabase;

beforeAll(async () => {
	mock = await createMockDatabase();
});

afterAll(() => mock?.close());

describe('createMockDatabase', () => {
	it('creates every table of the Drizzle schema', async () => {
		const rows = (await mock.db.execute(sql`
			select table_name from information_schema.tables
			where table_schema = 'public' and table_name in ('accounts', 'business_offers', 'reservations', 'recurring_gifts')
		`)) as unknown as { table_name: string }[];
		expect(rows.map((row) => row.table_name).sort()).toEqual([
			'accounts',
			'business_offers',
			'recurring_gifts',
			'reservations'
		]);
	});

	it('normalises execute() to the postgres-js row array shape', async () => {
		const rows = await mock.db.execute(sql`select 1 as one, 'two' as two`);
		expect(rows).toEqual([{ one: 1, two: 'two' }]);
	});

	it('starts empty so each suite can seed what it needs', async () => {
		const rows = (await mock.db.execute(
			sql`select count(*)::int as count from accounts`
		)) as unknown as { count: number }[];
		expect(rows[0].count).toBe(0);
	});
});
