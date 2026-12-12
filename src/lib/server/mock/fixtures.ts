// src/lib/server/mock/fixtures.ts
/**
 * One-call test fixtures for code that needs a database.
 *
 * `createSeededMock()` gives a fresh in-process Postgres with the full demo
 * seed on a fixed clock, so rows with relative dates are reproducible:
 *
 * ```ts
 * let mock: MockDatabase;
 * beforeEach(async () => (mock = await createSeededMock()));
 * afterEach(() => mock.close());
 * ```
 */
import { createMockDatabase, type MockDatabase } from './database';
import { seedMockDatabase } from './seed';

/** Fixed clock for the seed: every relative date is derived from it. */
export const TEST_NOW = new Date('2026-03-12T14:30:00Z');

/** Create an empty mock database (schema only). */
export { createMockDatabase, type MockDatabase };

/** Create a mock database with the demo seed applied. */
export async function createSeededMock(now: Date = TEST_NOW): Promise<MockDatabase> {
	const mock = await createMockDatabase();
	await seedMockDatabase(mock.db, now);
	return mock;
}
