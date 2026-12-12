import { describe, expect, it } from 'vitest';
import { isMockEnabled, isOfflineMode, mockableFetch } from './index';

// vitest.config.ts serves .env.example with MOCK=true and an empty DATABASE_URL.
describe('mock mode flags', () => {
	it('enables mocking from MOCK', () => {
		expect(isMockEnabled()).toBe(true);
	});

	it('is fully offline without a database URL', () => {
		expect(isOfflineMode()).toBe(true);
	});
});

describe('mockableFetch', () => {
	it('serves mocked REST calls in-process', async () => {
		const response = await mockableFetch('https://api.zarinpal.com/pg/v4/payment/request.json', {
			method: 'POST'
		});
		const body = await response.json();
		expect(response.status).toBe(200);
		expect(body.data.code).toBe(100);
		expect(body.data.authority).toMatch(/^MOCK_/);
	});

	it('answers unknown routes with 501 instead of hitting the network', async () => {
		const response = await mockableFetch('https://example.com/not/mocked', { method: 'GET' });
		expect(response.status).toBe(501);
	});
});
