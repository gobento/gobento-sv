import { describe, expect, it } from 'vitest';
import {
	formatDate,
	formatDateTime,
	formatDayMonth,
	formatMonthYear,
	formatTimeOfDay
} from './dates.js';

// All inputs are built from local date parts on purpose: the formatters use the
// local timezone, so the tests stay deterministic wherever they run.
const local = (year: number, month: number, day: number, hours = 0, minutes = 0) =>
	new Date(year, month - 1, day, hours, minutes);

describe('formatDate', () => {
	it('formats as dd.mm.yyyy', () => {
		expect(formatDate(local(2026, 3, 5))).toBe('05.03.2026');
	});

	it('pads day and month but not the year', () => {
		expect(formatDate(local(2026, 1, 1))).toBe('01.01.2026');
		expect(formatDate(local(2026, 12, 31))).toBe('31.12.2026');
	});

	it('accepts an ISO date-time string', () => {
		expect(formatDate('2026-03-05T08:05:00')).toBe('05.03.2026');
	});

	it('accepts a timestamp', () => {
		expect(formatDate(local(2026, 3, 5).getTime())).toBe('05.03.2026');
	});

	it('accepts a Date instance', () => {
		const date = local(2026, 3, 5);
		expect(formatDate(date)).toBe('05.03.2026');
	});

	it('handles a leap day', () => {
		expect(formatDate(local(2024, 2, 29))).toBe('29.02.2024');
	});

	it('ignores the time of day', () => {
		expect(formatDate(local(2026, 3, 5, 23, 59))).toBe('05.03.2026');
	});
});

describe('formatTimeOfDay', () => {
	it.each([
		[local(2026, 3, 5, 8, 5), '08:05'],
		[local(2026, 3, 5, 0, 0), '00:00'],
		[local(2026, 3, 5, 23, 59), '23:59'],
		[local(2026, 3, 5, 12, 30), '12:30']
	])('formats %s as %s', (value, expected) => {
		expect(formatTimeOfDay(value)).toBe(expected);
	});

	it('accepts a time string', () => {
		expect(formatTimeOfDay('2026-03-05T08:05:00')).toBe('08:05');
	});

	it('uses 24h hours, not 12h', () => {
		expect(formatTimeOfDay(local(2026, 3, 5, 18, 0))).toBe('18:00');
	});
});

describe('formatDateTime', () => {
	it('joins date and time with a comma', () => {
		expect(formatDateTime(local(2026, 3, 5, 8, 5))).toBe('05.03.2026, 08:05');
	});

	it('is exactly formatDate + ", " + formatTimeOfDay', () => {
		const value = local(2025, 12, 31, 23, 59);
		expect(formatDateTime(value)).toBe(`${formatDate(value)}, ${formatTimeOfDay(value)}`);
	});

	it('pads midnight', () => {
		expect(formatDateTime(local(2026, 1, 2))).toBe('02.01.2026, 00:00');
	});
});

describe('formatDayMonth', () => {
	it('formats as dd.mm.', () => {
		expect(formatDayMonth(local(2026, 3, 5))).toBe('05.03.');
	});

	it('pads both parts', () => {
		expect(formatDayMonth(local(2026, 1, 1))).toBe('01.01.');
	});

	it('drops the year', () => {
		expect(formatDayMonth(local(1999, 12, 31, 18, 45))).toBe('31.12.');
	});
});

describe('formatMonthYear', () => {
	it('formats as mm.yyyy', () => {
		expect(formatMonthYear(local(2026, 3, 5))).toBe('03.2026');
	});

	it('pads the month', () => {
		expect(formatMonthYear(local(2026, 1, 15))).toBe('01.2026');
	});

	it('handles December and a year boundary', () => {
		expect(formatMonthYear(local(2026, 12, 31, 23, 59))).toBe('12.2026');
		expect(formatMonthYear(local(2027, 1, 1))).toBe('01.2027');
	});
});
