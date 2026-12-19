// src/routes/(dock)/admin/telemetry/+page.server.ts
import type { PageServerLoad } from './$types';
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db.js';
import { assertAdmin } from '#lib/server/admin.js';
import { pruneTelemetry, TELEMETRY_RETENTION_DAYS } from '#lib/server/telemetry.js';
import { VITAL_NAMES } from '#lib/telemetry.js';
import {
	num,
	percentChange,
	requestBreakdown,
	rows,
	routeLatency,
	statusDistribution,
	vitalSummary,
	windowSummary
} from '#lib/server/telemetryInsights.js';

const RANGES = {
	'24h': { hours: 24, bucket: 'hour' },
	'7d': { hours: 24 * 7, bucket: 'day' },
	'30d': { hours: 24 * 30, bucket: 'day' }
} as const;
type Range = keyof typeof RANGES;

export const load: PageServerLoad = async ({ locals, url }) => {
	assertAdmin(locals.account);

	const requested = url.searchParams.get('range') ?? '24h';
	const range: Range = requested in RANGES ? (requested as Range) : '24h';
	const { hours, bucket } = RANGES[range];
	const now = Date.now();
	const since = new Date(now - hours * 60 * 60 * 1000);
	// The window just before this one, for the "vs previous" deltas.
	const previousSince = new Date(now - 2 * hours * 60 * 60 * 1000);
	// Raw SQL gets ISO strings: postgres-js can't send a Date in a raw query.
	const sinceIso = since.toISOString();
	const previousSinceIso = previousSince.toISOString();

	await pruneTelemetry().catch((error) => console.error('Telemetry prune failed:', error));

	const [
		summary,
		previousSummary,
		[errorCounts],
		statuses,
		timeline,
		routes,
		slowRoutes,
		vitals,
		slowPages,
		errorGroups,
		breakdown
	] = await Promise.all([
		windowSummary(sinceIso),
		windowSummary(previousSinceIso, sinceIso),
		rows<Record<string, unknown>>(sql`
			SELECT
				COUNT(*) FILTER (WHERE kind = 'server_error' AND status >= 500)::int AS crashes,
				COUNT(*) FILTER (WHERE kind = 'client_error')::int AS browser_errors
			FROM telemetry_events
			WHERE kind IN ('server_error', 'client_error') AND created_at >= ${sinceIso}::timestamptz
		`),
		statusDistribution(sinceIso),
		rows<Record<string, unknown>>(sql`
			SELECT
				date_trunc(${bucket}, created_at) AS bucket,
				COUNT(*)::int AS requests,
				COUNT(*) FILTER (WHERE status >= 500)::int AS errors,
				percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95
			FROM telemetry_events
			WHERE kind = 'request' AND created_at >= ${sinceIso}::timestamptz
			GROUP BY 1
			ORDER BY 1
		`),
		routeLatency(sinceIso, null, 25),
		rows<Record<string, unknown>>(sql`
			SELECT
				route,
				COUNT(*)::int AS samples,
				percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95
			FROM telemetry_events
			WHERE kind = 'request'
				AND created_at >= ${sinceIso}::timestamptz
				AND duration_ms IS NOT NULL
			GROUP BY route
			HAVING COUNT(*) >= 3
			ORDER BY p95 DESC
			LIMIT 10
		`),
		vitalSummary(sinceIso),
		rows<Record<string, unknown>>(sql`
			SELECT
				route,
				COUNT(*)::int AS samples,
				percentile_cont(0.75) WITHIN GROUP (ORDER BY value) AS p75
			FROM telemetry_events
			WHERE kind = 'vital' AND name = 'lcp' AND created_at >= ${sinceIso}::timestamptz
			GROUP BY route
			ORDER BY p75 DESC
			LIMIT 10
		`),
		rows<Record<string, unknown>>(sql`
			SELECT
				kind,
				message,
				MIN(route) AS route,
				MAX(status) AS status,
				COUNT(*)::int AS occurrences,
				MAX(created_at) AS last_seen,
				(ARRAY_AGG(error_id ORDER BY created_at DESC))[1] AS error_id,
				(ARRAY_AGG(stack ORDER BY created_at DESC))[1] AS stack
			FROM telemetry_events
			WHERE created_at >= ${sinceIso}::timestamptz
				AND (kind = 'client_error' OR (kind = 'server_error' AND status >= 500))
			GROUP BY kind, message
			ORDER BY last_seen DESC
			LIMIT 30
		`),
		requestBreakdown(sinceIso)
	]);

	const errors = summary.serverErrors + summary.clientErrors;

	return {
		range,
		ranges: Object.keys(RANGES) as Range[],
		bucket,
		retentionDays: TELEMETRY_RETENTION_DAYS,
		summary: {
			...summary,
			// Server errors plus 4xx and browser-reported errors, for one headline number.
			errors,
			crashes: Number(errorCounts?.crashes ?? 0),
			browserErrors: Number(errorCounts?.browser_errors ?? 0),
			// Deltas in percent against the previous window; null when there is no base.
			requestsDelta: percentChange(summary.requests, previousSummary.requests),
			p95Delta: percentChange(summary.p95, previousSummary.p95),
			errorsDelta: percentChange(
				errors,
				previousSummary.serverErrors + previousSummary.clientErrors
			)
		},
		statuses,
		timeline: timeline.map((row) => ({
			bucket: new Date(row.bucket as string).toISOString(),
			requests: Number(row.requests),
			errors: Number(row.errors),
			p95: num(row.p95)
		})),
		routes,
		slowRoutes: slowRoutes.map((row) => ({
			route: row.route as string | null,
			samples: Number(row.samples),
			p95: num(row.p95)
		})),
		vitals: VITAL_NAMES.map((name) => {
			const row = vitals.find((item) => item.name === name);
			return { name, samples: row?.samples ?? 0, p75: row?.p75 ?? null };
		}),
		slowPages: slowPages.map((row) => ({
			route: row.route as string | null,
			samples: Number(row.samples),
			p75: num(row.p75)
		})),
		errors: errorGroups.map((row) => ({
			kind: row.kind as 'server_error' | 'client_error',
			message: String(row.message ?? ''),
			route: row.route as string | null,
			status: num(row.status),
			occurrences: Number(row.occurrences),
			lastSeen: new Date(row.last_seen as string).toISOString(),
			errorId: row.error_id as string | null,
			stack: row.stack as string | null
		})),
		byAccountType: breakdown.byAccountType,
		byDevice: breakdown.byDevice
	};
};
