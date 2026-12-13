import { describe, expect, it } from 'vitest';
import {
	createStarsInvoice,
	parseStarsPayload,
	starsEnabled,
	starsPayload,
	usdtToStars
} from './stars';

describe('stars payload', () => {
	it('round-trips a payment and account', () => {
		const payload = starsPayload('pay-1', 'acc-42');
		expect(payload).toBe('gobento:pay-1:acc-42');
		expect(parseStarsPayload(payload)).toEqual({ paymentId: 'pay-1', userAccountId: 'acc-42' });
	});

	it.each([
		null,
		undefined,
		'',
		'gobento',
		'gobento::1',
		'gobento:p',
		'other:p:1',
		'gobento:p:1:2'
	])('rejects %j', (payload) => {
		expect(parseStarsPayload(payload)).toBeNull();
	});
});

describe('usdtToStars', () => {
	it('converts at the configured rate', () => {
		expect(usdtToStars(1)).toBe(50);
		expect(usdtToStars(2)).toBe(100);
	});

	it('rounds up to whole Stars', () => {
		expect(usdtToStars(1.01)).toBe(51);
		expect(usdtToStars(0.001)).toBe(1);
	});

	it('always charges at least one Star', () => {
		expect(usdtToStars(0)).toBe(1);
		expect(usdtToStars(-5)).toBe(1);
	});
});

describe('createStarsInvoice', () => {
	it('is enabled when a bot token is configured', () => {
		expect(starsEnabled()).toBe(true);
	});

	it('creates a mock invoice link in offline mode', async () => {
		const result = await createStarsInvoice({
			title: 'Surprise bag',
			description: 'Pickup tomorrow',
			paymentId: 'pay-1',
			userAccountId: 'acc-42',
			stars: 50
		});
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.url).toContain('t.me');
			expect(result.url).toContain(encodeURIComponent(starsPayload('pay-1', 'acc-42')));
		}
	});
});
