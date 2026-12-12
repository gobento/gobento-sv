import { describe, expect, it } from 'vitest';
import { ANALYTICS_RANGES, parseAnalyticsDays, rangeLabel } from './analytics.js';

describe('ANALYTICS_RANGES', () => {
	it('offers 7, 30 and 90 day windows', () => {
		expect(ANALYTICS_RANGES).toEqual([7, 30, 90]);
	});
});

describe('parseAnalyticsDays', () => {
	it.each([
		['7', 7],
		['30', 30],
		['90', 90]
	] as const)('accepts the supported value %j', (value, expected) => {
		expect(parseAnalyticsDays(value)).toBe(expected);
	});

	it('accepts numeric strings with surrounding whitespace', () => {
		expect(parseAnalyticsDays(' 7 ')).toBe(7);
		expect(parseAnalyticsDays('\t90\n')).toBe(90);
	});

	it('accepts alternative numeric spellings', () => {
		expect(parseAnalyticsDays('07')).toBe(7);
		expect(parseAnalyticsDays('7.0')).toBe(7);
		expect(parseAnalyticsDays('3e1')).toBe(30);
	});

	it.each([
		null,
		undefined,
		'',
		'0',
		'1',
		'31',
		'365',
		'-7',
		'7.5',
		'abc',
		'seven',
		'Infinity',
		'NaN'
	])('falls back to 30 for %j', (value) => {
		expect(parseAnalyticsDays(value)).toBe(30);
	});

	it('only ever returns a member of ANALYTICS_RANGES', () => {
		for (const value of ['7', '30', '90', '8', '', null, 'garbage']) {
			expect(ANALYTICS_RANGES).toContain(parseAnalyticsDays(value));
		}
	});
});

describe('rangeLabel', () => {
	it.each([
		[7, 'Last 7 days'],
		[30, 'Last 30 days'],
		[90, 'Last 90 days']
	] as const)('labels a %i day window', (days, expected) => {
		expect(rangeLabel(days)).toBe(expected);
	});
});
