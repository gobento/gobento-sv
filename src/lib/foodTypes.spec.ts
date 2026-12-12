import { describe, expect, it } from 'vitest';
import { FOOD_TYPES, FOOD_TYPE_LABELS, isFoodType, parseFoodTypes } from './foodTypes.js';

describe('FOOD_TYPES', () => {
	it('contains the eight supported categories', () => {
		expect(FOOD_TYPES).toHaveLength(8);
		expect(FOOD_TYPES).toEqual([
			'bakery',
			'produce',
			'dairy',
			'prepared_meals',
			'packaged_dry',
			'frozen',
			'beverages',
			'other'
		]);
	});

	it('has no duplicates', () => {
		expect(new Set(FOOD_TYPES).size).toBe(FOOD_TYPES.length);
	});
});

describe('FOOD_TYPE_LABELS', () => {
	it('has a non-empty label for every food type and nothing else', () => {
		expect(Object.keys(FOOD_TYPE_LABELS).sort()).toEqual([...FOOD_TYPES].sort());
		for (const type of FOOD_TYPES) {
			expect(FOOD_TYPE_LABELS[type].length).toBeGreaterThan(0);
		}
	});

	it('uses human-readable labels', () => {
		expect(FOOD_TYPE_LABELS.bakery).toBe('Bakery & bread');
		expect(FOOD_TYPE_LABELS.prepared_meals).toBe('Prepared meals');
		expect(FOOD_TYPE_LABELS.other).toBe('Other');
	});
});

describe('isFoodType', () => {
	it.each(FOOD_TYPES)('accepts %s', (type) => {
		expect(isFoodType(type)).toBe(true);
	});

	it.each([
		'',
		'Bakery',
		'BAKERY',
		'bakery ',
		' bakery',
		'pizza',
		'prepared meals',
		'bäckerei',
		null,
		undefined,
		42,
		0,
		true,
		{},
		[],
		['bakery'],
		Symbol('bakery')
	])('rejects %p', (value) => {
		expect(isFoodType(value)).toBe(false);
	});
});

describe('parseFoodTypes', () => {
	it('returns an empty list for empty input', () => {
		expect(parseFoodTypes([])).toEqual([]);
	});

	it('keeps valid types in their original order', () => {
		expect(parseFoodTypes(['frozen', 'bakery', 'produce'])).toEqual([
			'frozen',
			'bakery',
			'produce'
		]);
	});

	it('drops invalid, empty, null and undefined entries', () => {
		expect(parseFoodTypes(['', 'pizza', null, undefined, 'dairy', 'Bakery'])).toEqual(['dairy']);
	});

	it('de-duplicates while keeping the first occurrence position', () => {
		expect(parseFoodTypes(['other', 'bakery', 'other', 'bakery', 'frozen'])).toEqual([
			'other',
			'bakery',
			'frozen'
		]);
	});

	it('accepts every known type', () => {
		expect(parseFoodTypes([...FOOD_TYPES])).toEqual([...FOOD_TYPES]);
	});

	it('returns a fresh array', () => {
		const first = parseFoodTypes(['bakery']);
		const second = parseFoodTypes(['bakery']);
		expect(first).toEqual(second);
		expect(first).not.toBe(second);
	});
});
