import { describe, expect, it } from 'vitest';
import {
	classifyStatus,
	errorRate,
	percentChange,
	summarize,
	tallyStatusClasses
} from './telemetryStats';

describe('percentChange', () => {
	it('reports growth and shrinkage in percent', () => {
		expect(percentChange(120, 100)).toBe(20);
		expect(percentChange(80, 100)).toBe(-20);
		expect(percentChange(100, 100)).toBe(0);
	});

	it('rounds to one decimal', () => {
		expect(percentChange(1, 3)).toBe(-66.7);
		expect(percentChange(101, 100)).toBe(1);
	});

	it('has no answer without a previous value', () => {
		expect(percentChange(5, 0)).toBeNull();
		expect(percentChange(null, 10)).toBeNull();
		expect(percentChange(10, null)).toBeNull();
	});
});

describe('errorRate', () => {
	it('is the share of errors in percent', () => {
		expect(errorRate(200, 10)).toBe(5);
		expect(errorRate(3, 1)).toBe(33.3);
	});

	it('is null without traffic', () => {
		expect(errorRate(0, 0)).toBeNull();
	});
});

describe('classifyStatus', () => {
	it('buckets statuses into classes', () => {
		expect(classifyStatus(200)).toBe('2xx');
		expect(classifyStatus(302)).toBe('3xx');
		expect(classifyStatus(404)).toBe('4xx');
		expect(classifyStatus(500)).toBe('5xx');
	});

	it('ignores missing and bogus statuses', () => {
		expect(classifyStatus(null)).toBeNull();
		expect(classifyStatus(Number.NaN)).toBeNull();
		expect(classifyStatus(99)).toBeNull();
	});
});

describe('tallyStatusClasses', () => {
	it('sums counts per class and always returns every class', () => {
		expect(
			tallyStatusClasses([
				{ status: 200, count: 10 },
				{ status: 201, count: 2 },
				{ status: 404, count: 3 },
				{ status: 500, count: 1 }
			])
		).toEqual({ '2xx': 12, '3xx': 0, '4xx': 3, '5xx': 1 });
	});

	it('skips rows without a usable status', () => {
		expect(tallyStatusClasses([{ status: null, count: 7 }])).toEqual({
			'2xx': 0,
			'3xx': 0,
			'4xx': 0,
			'5xx': 0
		});
	});
});

describe('summarize', () => {
	it('turns a raw database row into typed numbers', () => {
		expect(
			summarize({
				requests: '20',
				server_errors: '2',
				client_errors: '3',
				p50: '12.5',
				p95: '40'
			})
		).toEqual({
			requests: 20,
			serverErrors: 2,
			clientErrors: 3,
			errorRate: 10,
			p50: 12.5,
			p95: 40
		});
	});

	it('handles an empty window', () => {
		expect(summarize(undefined)).toEqual({
			requests: 0,
			serverErrors: 0,
			clientErrors: 0,
			errorRate: null,
			p50: null,
			p95: null
		});
	});
});
