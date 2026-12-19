// src/lib/server/telemetryInsights.ts
/**
 * Shared aggregations over `telemetry_events`, used by the admin telemetry
 * page and by the performance card businesses see on /analytics.
 *
 * Every query takes an optional account id: `null` means platform-wide
 * (admins), a concrete id restricts the rows to that account's own traffic.
 */
import { sql } from 'drizzle-orm';
import { db } from './db.js';
import {
	num,
	summarize,
	tallyStatusClasses,
	type StatusClass,
	type WindowSummary
} from '#lib/telemetryStats.js';

export type { WindowSummary, StatusClass } from '#lib/telemetryStats.js';
export {
	num,
	percentChange,
	errorRate,
	classifyStatus,
	tallyStatusClasses,
	STATUS_CLASSES
} from '#lib/telemetryStats.js';

export interface RouteLatency {
	route: string | null;
	requests: number;
	errors: number;
	p50: number | null;
	p95: number | null;
}

export interface VitalSummary {
	name: string;
	samples: number;
	p75: number | null;
}

export async function rows<T>(query: ReturnType<typeof sql>): Promise<T[]> {
	return (await db.execute(query)) as unknown as T[];
}

/**
 * Request count, error count and latency percentiles in one window.
 * `untilIso` is exclusive and defaults to "now".
 */
export async function windowSummary(
	sinceIso: string,
	untilIso: string | null = null,
	accountId: string | null = null
): Promise<WindowSummary> {
	const [row] = await rows<Record<string, unknown>>(sql`
		SELECT
			COUNT(*)::int AS requests,
			COUNT(*) FILTER (WHERE status >= 500)::int AS server_errors,
			COUNT(*) FILTER (WHERE status >= 400 AND status < 500)::int AS client_errors,
			percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS p50,
			percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95
		FROM telemetry_events
		WHERE kind = 'request'
			AND created_at >= ${sinceIso}::timestamptz
			AND (${untilIso}::timestamptz IS NULL OR created_at < ${untilIso}::timestamptz)
			AND (${accountId}::text IS NULL OR account_id = ${accountId})
	`);
	return summarize(row);
}

/** Busiest routes in a window, with their error counts and latencies. */
export async function routeLatency(
	sinceIso: string,
	accountId: string | null = null,
	limit = 10
): Promise<RouteLatency[]> {
	const result = await rows<Record<string, unknown>>(sql`
		SELECT
			route,
			COUNT(*)::int AS requests,
			COUNT(*) FILTER (WHERE status >= 500)::int AS errors,
			percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS p50,
			percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95
		FROM telemetry_events
		WHERE kind = 'request'
			AND created_at >= ${sinceIso}::timestamptz
			AND (${accountId}::text IS NULL OR account_id = ${accountId})
		GROUP BY route
		ORDER BY requests DESC
		LIMIT ${limit}
	`);
	return result.map((row) => ({
		route: row.route as string | null,
		requests: Number(row.requests),
		errors: Number(row.errors),
		p50: num(row.p50),
		p95: num(row.p95)
	}));
}

/** p75 of every browser vital collected in the window. */
export async function vitalSummary(
	sinceIso: string,
	accountId: string | null = null
): Promise<VitalSummary[]> {
	const result = await rows<Record<string, unknown>>(sql`
		SELECT
			name,
			COUNT(*)::int AS samples,
			percentile_cont(0.75) WITHIN GROUP (ORDER BY value) AS p75
		FROM telemetry_events
		WHERE kind = 'vital'
			AND created_at >= ${sinceIso}::timestamptz
			AND (${accountId}::text IS NULL OR account_id = ${accountId})
		GROUP BY name
	`);
	return result.map((row) => ({
		name: String(row.name),
		samples: Number(row.samples),
		p75: num(row.p75)
	}));
}

/** Request counts grouped by account type or device for the admin breakdown. */
export async function requestBreakdown(sinceIso: string): Promise<{
	byAccountType: Array<{ key: string; count: number }>;
	byDevice: Array<{ key: string; count: number }>;
}> {
	const breakdown = await rows<Record<string, unknown>>(sql`
		SELECT
			COALESCE(account_type, 'anonymous') AS account_type,
			COALESCE(device, 'desktop') AS device,
			COUNT(*)::int AS requests
		FROM telemetry_events
		WHERE kind = 'request' AND created_at >= ${sinceIso}::timestamptz
		GROUP BY 1, 2
	`);

	const byAccountType = new Map<string, number>();
	const byDevice = new Map<string, number>();
	for (const row of breakdown) {
		const count = Number(row.requests);
		const type = String(row.account_type);
		const device = String(row.device);
		byAccountType.set(type, (byAccountType.get(type) ?? 0) + count);
		byDevice.set(device, (byDevice.get(device) ?? 0) + count);
	}
	const sorted = (map: Map<string, number>) =>
		[...map].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
	return { byAccountType: sorted(byAccountType), byDevice: sorted(byDevice) };
}

/** Status-class distribution for one window. */
export async function statusDistribution(
	sinceIso: string,
	accountId: string | null = null
): Promise<Record<StatusClass, number>> {
	const result = await rows<Record<string, unknown>>(sql`
		SELECT status, COUNT(*)::int AS count
		FROM telemetry_events
		WHERE kind = 'request'
			AND created_at >= ${sinceIso}::timestamptz
			AND (${accountId}::text IS NULL OR account_id = ${accountId})
		GROUP BY status
	`);
	return tallyStatusClasses(
		result.map((row) => ({ status: num(row.status), count: Number(row.count) }))
	);
}
