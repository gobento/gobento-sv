// src/lib/telemetryStats.ts
/**
 * Pure helpers shared by the admin telemetry page and the business
 * performance card. No database access - see `$lib/server/telemetryInsights`
 * for the queries that feed them.
 */

export interface WindowSummary {
	requests: number;
	serverErrors: number;
	clientErrors: number;
	/** Share of requests answered with 5xx, in percent. */
	errorRate: number | null;
	p50: number | null;
	p95: number | null;
}

export type StatusClass = '2xx' | '3xx' | '4xx' | '5xx';

export const STATUS_CLASSES: StatusClass[] = ['2xx', '3xx', '4xx', '5xx'];

export const num = (value: unknown): number | null =>
	value === null || value === undefined ? null : Number(value);

/** Percent change from `previous` to `current`, rounded to one decimal. */
export function percentChange(current: number | null, previous: number | null): number | null {
	if (current === null || previous === null || previous === 0) return null;
	return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Share of errors in percent, or null when there was no traffic. */
export function errorRate(requests: number, errors: number): number | null {
	if (!requests) return null;
	return Math.round((errors / requests) * 1000) / 10;
}

/** Bucket an HTTP status into its class; null for missing or bogus statuses. */
export function classifyStatus(status: number | null): StatusClass | null {
	if (status === null || !Number.isFinite(status) || status < 100) return null;
	if (status < 300) return '2xx';
	if (status < 400) return '3xx';
	if (status < 500) return '4xx';
	return '5xx';
}

/** Sum counts per status class, always returning every class. */
export function tallyStatusClasses(
	rows: Array<{ status: number | null; count: number }>
): Record<StatusClass, number> {
	const tally: Record<StatusClass, number> = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
	for (const row of rows) {
		const bucket = classifyStatus(row.status);
		if (bucket) tally[bucket] += Number(row.count) || 0;
	}
	return tally;
}

/** Normalise a raw summary row returned by the summary query. */
export function summarize(row: Record<string, unknown> | undefined): WindowSummary {
	const requests = Number(row?.requests ?? 0);
	const serverErrors = Number(row?.server_errors ?? 0);
	return {
		requests,
		serverErrors,
		clientErrors: Number(row?.client_errors ?? 0),
		errorRate: errorRate(requests, serverErrors),
		p50: num(row?.p50),
		p95: num(row?.p95)
	};
}
