import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	calculateDistance,
	downloadBase64Pdf,
	formatDate,
	formatDistance,
	formatPrice,
	formatTime
} from './util.js';

const local = (year: number, month: number, day: number, hours = 0, minutes = 0) =>
	new Date(year, month - 1, day, hours, minutes);

describe('formatTime', () => {
	it('returns an empty string for null', () => {
		expect(formatTime(null)).toBe('');
	});

	it('returns an empty string for an empty string', () => {
		expect(formatTime('')).toBe('');
	});

	it.each([
		['08:05', '08:05'],
		['23:59', '23:59'],
		['00:00', '00:00'],
		['14:30:45', '14:30'],
		['8:5', '8:5']
	])('passes the string %j through as %j', (value, expected) => {
		expect(formatTime(value)).toBe(expected);
	});

	it.each([
		[local(2026, 3, 5, 8, 5), '08:05'],
		[local(2026, 3, 5, 0, 0), '00:00'],
		[local(2026, 3, 5, 23, 59), '23:59'],
		[local(2026, 3, 5, 9, 7), '09:07']
	])('pads Date values (%s)', (value, expected) => {
		expect(formatTime(value)).toBe(expected);
	});
});

describe('formatDate', () => {
	it('says "No expiry" for null', () => {
		expect(formatDate(null)).toBe('No expiry');
	});

	it('says "No expiry" for an empty string', () => {
		expect(formatDate('')).toBe('No expiry');
	});

	it('formats dd.mm.yyyy', () => {
		expect(formatDate(local(2026, 3, 5))).toBe('05.03.2026');
	});

	it('accepts an ISO date-time string', () => {
		expect(formatDate('2026-03-05T08:05:00')).toBe('05.03.2026');
	});

	it('handles a leap day', () => {
		expect(formatDate(local(2024, 2, 29))).toBe('29.02.2024');
	});
});

describe('calculateDistance', () => {
	const berlin = { lat: 52.52, lon: 13.405 };
	const paris = { lat: 48.8566, lon: 2.3522 };

	it('is zero for the same point', () => {
		expect(calculateDistance(berlin.lat, berlin.lon, berlin.lat, berlin.lon)).toBe(0);
	});

	it('computes a known city distance in kilometres', () => {
		const distance = calculateDistance(berlin.lat, berlin.lon, paris.lat, paris.lon);
		expect(distance).toBeCloseTo(877.46, 1);
	});

	it('is about 111.19 km for one degree of latitude at the equator', () => {
		expect(calculateDistance(0, 0, 0, 1)).toBeCloseTo(111.195, 2);
	});

	it('is symmetric', () => {
		const forward = calculateDistance(berlin.lat, berlin.lon, paris.lat, paris.lon);
		const backward = calculateDistance(paris.lat, paris.lon, berlin.lat, berlin.lon);
		expect(backward).toBeCloseTo(forward, 10);
	});

	it('shrinks towards the poles for the same longitude difference', () => {
		const equator = calculateDistance(0, 0, 0, 10);
		const arctic = calculateDistance(80, 0, 80, 10);
		expect(arctic).toBeLessThan(equator);
	});

	it('is half the circumference for opposite points', () => {
		expect(calculateDistance(0, 0, 0, 180)).toBeCloseTo(Math.PI * 6371, 5);
	});

	it('handles negative coordinates', () => {
		// Sydney to Buenos Aires crosses the equator and the antimeridian region.
		expect(calculateDistance(-33.8688, 151.2093, -34.6037, -58.3816)).toBeGreaterThan(10_000);
	});
});

describe('formatPrice', () => {
	it('formats USDT with two decimals and a suffix', () => {
		expect(formatPrice(12.5, 'USDT')).toBe('12.50 USDT');
		expect(formatPrice(0, 'USDT')).toBe('0.00 USDT');
		expect(formatPrice(1234.567, 'USDT')).toBe('1234.57 USDT');
	});

	it('formats euros with German separators', () => {
		expect(formatPrice(1234.5, 'EUR').replace(/\u00a0/g, ' ')).toBe('1.234,50 €');
		expect(formatPrice(0, 'EUR').replace(/\u00a0/g, ' ')).toBe('0,00 €');
	});

	it('formats other currencies with the German locale too', () => {
		const formatted = formatPrice(99.9, 'USD').replace(/\u00a0/g, ' ');
		expect(formatted).toContain('99,90');
		expect(formatted).toMatch(/\$/);
	});

	it('formats IRR in Persian digits with the تومان suffix', () => {
		expect(formatPrice(1234, 'IRR')).toBe('۱٬۲۳۴ تومان');
		expect(formatPrice(0, 'IRR')).toBe('۰ تومان');
	});
});

describe('formatDistance', () => {
	it('returns null for null', () => {
		expect(formatDistance(null)).toBeNull();
	});

	it('formats sub-kilometre distances in metres', () => {
		expect(formatDistance(0)).toBe('0m');
		expect(formatDistance(0.1234)).toBe('123m');
		expect(formatDistance(0.5)).toBe('500m');
		expect(formatDistance(0.9994)).toBe('999m');
	});

	it('switches to kilometres at exactly 1 km', () => {
		expect(formatDistance(0.9996)).toBe('1000m');
		expect(formatDistance(1)).toBe('1.0km');
	});

	it('formats kilometres with one decimal', () => {
		expect(formatDistance(1.234)).toBe('1.2km');
		expect(formatDistance(12.34)).toBe('12.3km');
		expect(formatDistance(1234.56)).toBe('1234.6km');
	});
});

describe('downloadBase64Pdf', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('builds a PDF blob, clicks a download link and cleans up', async () => {
		const link = { href: '', download: '', click: vi.fn() };
		const appendChild = vi.fn();
		const removeChild = vi.fn();
		const createElement = vi.fn(() => link);
		vi.stubGlobal('document', {
			createElement,
			body: { appendChild, removeChild }
		});
		const createObjectURL = vi
			.spyOn(URL, 'createObjectURL')
			.mockReturnValue('blob:test-pdf' as unknown as string);
		const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

		// btoa('hello pdf') -> aGVsbG8gcGRm
		downloadBase64Pdf('aGVsbG8gcGRm', 'receipt.pdf');

		expect(createElement).toHaveBeenCalledWith('a');
		expect(link.href).toBe('blob:test-pdf');
		expect(link.download).toBe('receipt.pdf');
		expect(appendChild).toHaveBeenCalledWith(link);
		expect(link.click).toHaveBeenCalledTimes(1);
		expect(removeChild).toHaveBeenCalledWith(link);
		expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-pdf');

		const blob = createObjectURL.mock.calls[0][0] as unknown as Blob;
		expect(blob.type).toBe('application/pdf');
		expect(await blob.text()).toBe('hello pdf');
	});

	it('decodes binary bytes, not just text', async () => {
		const link = { href: '', download: '', click: vi.fn() };
		vi.stubGlobal('document', {
			createElement: () => link,
			body: { appendChild: vi.fn(), removeChild: vi.fn() }
		});
		const createObjectURL = vi
			.spyOn(URL, 'createObjectURL')
			.mockReturnValue('blob:binary' as unknown as string);
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

		// Bytes 0x00, 0xff, 0x80
		downloadBase64Pdf('AP+A', 'file.pdf');

		const blob = createObjectURL.mock.calls[0][0] as unknown as Blob;
		const bytes = new Uint8Array(await blob.arrayBuffer());
		expect([...bytes]).toEqual([0, 255, 128]);
	});

	it('handles an empty payload', async () => {
		const link = { href: '', download: '', click: vi.fn() };
		vi.stubGlobal('document', {
			createElement: () => link,
			body: { appendChild: vi.fn(), removeChild: vi.fn() }
		});
		const createObjectURL = vi
			.spyOn(URL, 'createObjectURL')
			.mockReturnValue('blob:empty' as unknown as string);
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

		downloadBase64Pdf('', 'empty.pdf');

		const blob = createObjectURL.mock.calls[0][0] as unknown as Blob;
		expect(blob.size).toBe(0);
		expect(link.click).toHaveBeenCalledTimes(1);
	});
});
