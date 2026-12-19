import { describe, expect, it } from 'vitest';
import { db } from './db';
import { telemetryEvents } from './telemetrySchema';
import { statusDistribution, windowSummary } from './telemetryInsights';

/** Account ids unique to this run; rows only live in this file's in-process database. */
const accountA = `spec-a-${crypto.randomUUID()}`;
const accountB = `spec-b-${crypto.randomUUID()}`;
const sinceIso = new Date(Date.now() - 60_000).toISOString();

describe('telemetry queries are scoped per account', () => {
	it('returns an account only its own rows, and everything platform-wide', async () => {
		await db.insert(telemetryEvents).values([
			{ kind: 'request', status: 200, durationMs: 10, route: '/a', accountId: accountA },
			{ kind: 'request', status: 500, durationMs: 30, route: '/a', accountId: accountA },
			{ kind: 'request', status: 200, durationMs: 20, route: '/b', accountId: accountB }
		]);

		const own = await windowSummary(sinceIso, null, accountA);
		expect(own.requests).toBe(2);
		expect(own.serverErrors).toBe(1);
		expect(own.errorRate).toBe(50);
		expect(own.p50).not.toBeNull();

		const other = await windowSummary(sinceIso, null, accountB);
		expect(other.requests).toBe(1);
		expect(other.serverErrors).toBe(0);

		const all = await windowSummary(sinceIso);
		expect(all.requests).toBeGreaterThanOrEqual(3);

		expect(await statusDistribution(sinceIso, accountA)).toEqual({
			'2xx': 1,
			'3xx': 0,
			'4xx': 0,
			'5xx': 1
		});
	});

	it('leaves out rows outside the window', async () => {
		const future = new Date(Date.now() + 60_000).toISOString();
		const none = await windowSummary(future, null, accountA);
		expect(none.requests).toBe(0);
		expect(none.errorRate).toBeNull();
	});
});
