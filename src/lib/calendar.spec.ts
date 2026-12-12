import { describe, expect, it } from 'vitest';
import {
	daysInMonth,
	monthGrid,
	monthLabel,
	parseISODate,
	shiftMonth,
	todayISO,
	toISODate
} from './calendar.js';

describe('parseISODate', () => {
	it('parses a valid date', () => {
		expect(parseISODate('2026-12-12')).toEqual({ year: 2026, month: 12, day: 12 });
	});

	it('accepts a leap day in a leap year', () => {
		expect(parseISODate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
	});

	it.each(['', 'nope', '2026-13-01', '2026-00-10', '2026-02-30', '2023-02-29', '2026-1-1'])(
		'rejects %j',
		(value) => {
			expect(parseISODate(value)).toBeNull();
		}
	);
});

describe('toISODate / todayISO', () => {
	it('pads month and day', () => {
		expect(toISODate(2026, 3, 5)).toBe('2026-03-05');
	});

	it('uses local date parts for today', () => {
		expect(todayISO(new Date(2026, 11, 9, 23, 30))).toBe('2026-12-09');
	});
});

describe('daysInMonth', () => {
	it.each([
		[2026, 1, 31],
		[2026, 2, 28],
		[2024, 2, 29],
		[2026, 4, 30],
		[2026, 12, 31]
	])('%i-%i has %i days', (year, month, days) => {
		expect(daysInMonth(year, month)).toBe(days);
	});
});

describe('shiftMonth', () => {
	it('moves forward across a year boundary', () => {
		expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
	});

	it('moves back across a year boundary', () => {
		expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
	});

	it('handles whole years', () => {
		expect(shiftMonth(2026, 6, -18)).toEqual({ year: 2024, month: 12 });
	});
});

describe('monthGrid', () => {
	it('starts weeks on Monday by default', () => {
		// December 2026 starts on a Tuesday.
		const grid = monthGrid(2026, 12);
		expect(grid[0].date).toBe('2026-11-30');
		expect(grid[1]).toMatchObject({ date: '2026-12-01', day: 1, inMonth: true });
	});

	it('can start weeks on Sunday', () => {
		const grid = monthGrid(2026, 12, 0);
		expect(grid[0].date).toBe('2026-11-29');
	});

	it('returns whole weeks only', () => {
		for (const [year, month] of [
			[2026, 1],
			[2024, 2],
			[2025, 6]
		]) {
			expect(monthGrid(year, month).length % 7).toBe(0);
		}
	});

	it('marks days outside the month', () => {
		const grid = monthGrid(2024, 2);
		expect(grid.filter((cell) => cell.inMonth)).toHaveLength(29);
		expect(grid[0].inMonth).toBe(false);
		expect(grid.at(-1)?.inMonth).toBe(false);
	});
});

describe('monthLabel', () => {
	it('names the month and year', () => {
		expect(monthLabel(2026, 12)).toBe('December 2026');
	});

	it('follows the locale', () => {
		expect(monthLabel(2026, 12, 'de')).toBe('Dezember 2026');
	});
});
