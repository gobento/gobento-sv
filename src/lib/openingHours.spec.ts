import { describe, expect, it } from 'vitest';
import {
	hoursSummary,
	isOpenAt,
	parseOpeningHours,
	serializeOpeningHours,
	weekdayOf,
	type OpeningHours
} from './openingHours';

// Monday 14 Sep 2026, 12:00 local.
const MONDAY_NOON = new Date(2026, 8, 14, 12, 0);

describe('opening hours', () => {
	it('round-trips valid hours and drops malformed ones', () => {
		const hours: OpeningHours = {
			mon: { open: '09:00', close: '18:00' },
			sat: { open: '10:00', close: '14:00' }
		};
		const raw = serializeOpeningHours(hours);
		expect(parseOpeningHours(raw)).toEqual(hours);

		expect(parseOpeningHours('not json')).toEqual({});
		expect(parseOpeningHours('{"mon":{"open":"9:00","close":"18:00"}}')).toEqual({});
		expect(parseOpeningHours('{"mon":{"open":"09:00","close":"18:00"},"tue":null}')).toEqual({
			mon: { open: '09:00', close: '18:00' }
		});
		expect(serializeOpeningHours({})).toBeNull();
	});

	it('knows the weekday of a date', () => {
		expect(weekdayOf(MONDAY_NOON)).toBe('mon');
		expect(weekdayOf(new Date(2026, 8, 20, 9, 0))).toBe('sun');
	});

	it('answers "open now" for plain and overnight windows', () => {
		const hours: OpeningHours = {
			mon: { open: '09:00', close: '18:00' },
			fri: { open: '18:00', close: '02:00' }
		};
		expect(isOpenAt(hours, MONDAY_NOON)).toBe(true);
		expect(isOpenAt(hours, new Date(2026, 8, 14, 8, 59))).toBe(false);
		expect(isOpenAt(hours, new Date(2026, 8, 14, 18, 0))).toBe(false);

		// Friday's window runs into Saturday morning.
		expect(isOpenAt(hours, new Date(2026, 8, 18, 23, 0))).toBe(true);
		expect(isOpenAt(hours, new Date(2026, 8, 19, 1, 30))).toBe(true);
		expect(isOpenAt(hours, new Date(2026, 8, 19, 2, 0))).toBe(false);
	});

	it('folds consecutive days with the same hours into one span', () => {
		const hours: OpeningHours = {
			mon: { open: '09:00', close: '18:00' },
			tue: { open: '09:00', close: '18:00' },
			wed: { open: '09:00', close: '18:00' },
			thu: { open: '09:00', close: '18:00' },
			fri: { open: '09:00', close: '18:00' },
			sat: { open: '10:00', close: '14:00' }
		};
		expect(hoursSummary(hours)).toBe('Mon–Fri 09:00–18:00 · Sat 10:00–14:00');
		expect(hoursSummary({})).toBe('');
	});
});
