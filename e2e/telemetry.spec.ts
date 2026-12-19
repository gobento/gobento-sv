import { expect, test } from '@playwright/test';

test.describe('telemetry', () => {
	test('the beacon accepts malformed payloads without failing', async ({ request }) => {
		const response = await request.post('/api/telemetry', {
			data: 'this is not json',
			headers: { 'content-type': 'application/json' }
		});
		// The beacon must always answer 204 so a broken payload never surfaces.
		expect(response.status()).toBe(204);
	});

	test('the beacon accepts a batch of browser events', async ({ request }) => {
		const response = await request.post('/api/telemetry', {
			data: [
				{ type: 'vital', name: 'lcp', value: 1234, route: '/discover' },
				{ type: 'error', message: 'boom', stack: null, route: '/discover' }
			]
		});
		expect(response.status()).toBe(204);
	});
});

test.describe('admin telemetry page', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/auth/login/demo?as=admin&next=/admin/telemetry');
		await page.waitForURL((url) => url.pathname === '/admin/telemetry');
	});

	test('shows the insight sections', async ({ page }) => {
		await expect(page.getByRole('heading', { name: 'Telemetry', level: 1 })).toBeVisible();
		await expect(page.getByText('Requests', { exact: true }).first()).toBeVisible();
		await expect(page.getByRole('heading', { name: /Slowest routes/ })).toBeVisible();
		await expect(page.getByText('Response status')).toBeVisible();
		await expect(page.getByRole('heading', { name: /Real-user performance/ })).toBeVisible();
	});

	test('switches the reporting range', async ({ page }) => {
		await page.getByRole('link', { name: '7 days' }).click();
		await expect(page).toHaveURL(/range=7d/);
		await expect(page.getByRole('link', { name: '7 days' })).toHaveClass(/btn-primary/);
	});
});

test.describe('business performance card', () => {
	test('a business sees its app performance on analytics', async ({ page }) => {
		await page.goto('/auth/login/demo?as=business&next=/analytics');
		await page.waitForURL((url) => url.pathname === '/analytics');
		await expect(page.getByRole('heading', { name: 'App performance' })).toBeVisible();
	});
});

test.describe('access control', () => {
	test('a customer cannot open the admin telemetry page', async ({ page }) => {
		await page.goto('/auth/login/demo?as=user&next=/admin/telemetry');
		await page.waitForURL((url) => url.pathname === '/admin/telemetry');
		await expect(page.getByText('This page is only accessible by administrators')).toBeVisible();
	});
});
