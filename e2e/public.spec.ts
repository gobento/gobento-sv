import { expect, test } from '@playwright/test';

const publicPages = [
	{ path: '/about', title: /About · GoBento/ },
	{ path: '/contact', title: /Contact · GoBento/ },
	{ path: '/changelog', title: /GoBento/ },
	{ path: '/terms-of-service', title: /GoBento/ },
	{ path: '/privacy-policy', title: /GoBento/ },
	{ path: '/auth/login', title: /Sign in · GoBento/ }
];

test.describe('public pages', () => {
	for (const { path, title } of publicPages) {
		test(`${path} renders`, async ({ page }) => {
			const response = await page.goto(path);
			expect(response?.status()).toBe(200);
			await expect(page).toHaveTitle(title);
		});
	}

	test('unknown routes show the 404 page', async ({ page }) => {
		const response = await page.goto('/this-page-does-not-exist');
		expect(response?.status()).toBe(404);
		await expect(page.getByText('Nothing on this shelf')).toBeVisible();
	});

	test('the login page offers every demo role in mock mode', async ({ page }) => {
		await page.goto('/auth/login');
		const demo = page.locator('section[aria-labelledby="demo-heading"]');
		await expect(demo.getByRole('link')).toHaveCount(7);
		await expect(demo.getByRole('link', { name: /Customer/ })).toHaveAttribute('href', /as=user/);
		await expect(demo.getByRole('link', { name: /Business/ })).toHaveAttribute(
			'href',
			/as=business/
		);
	});
});
