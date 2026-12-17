import { expect, test } from '@playwright/test';

test.describe('sign-in', () => {
	test('a protected page redirects to the login page', async ({ page }) => {
		await page.goto('/profile');
		await expect(page).toHaveURL(/\/auth\/login\?next=%2Fprofile/);
	});

	test('demo sign-in as a customer opens Discover', async ({ page }) => {
		await page.goto('/auth/login');
		await page.getByRole('link', { name: /Customer/ }).click();
		await expect(page).toHaveURL(/\/discover/);
		await expect(page.getByRole('heading', { name: /Rescue something/ })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Sign out' })).toBeVisible();
	});

	test('demo sign-in as a business opens the Dashboard', async ({ page }) => {
		await page.goto('/auth/login');
		await page.getByRole('link', { name: /Business/ }).click();
		await expect(page).toHaveURL(/\/dashboard/);
		await expect(page.getByRole('link', { name: 'Offers' }).first()).toBeVisible();
	});

	test('signing out returns to the login page', async ({ page }) => {
		await page.goto('/auth/login');
		await page.getByRole('link', { name: /Customer/ }).click();
		await expect(page).toHaveURL(/\/discover/);
		await page.getByRole('link', { name: 'Sign out' }).click();
		await expect(page).toHaveURL(/\/auth\/login/);
	});
});

test.describe('customer navigation', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/auth/login');
		await page.getByRole('link', { name: /Customer/ }).click();
		await expect(page).toHaveURL(/\/discover/);
	});

	test('the dock navigates between the main pages', async ({ page }) => {
		for (const [label, path] of [
			['Orders', '/reservations'],
			['Favorites', '/favorites'],
			['Profile', '/profile']
		] as const) {
			await page
				.getByRole('navigation', { name: 'Main' })
				.first()
				.getByRole('link', { name: label, exact: true })
				.click();
			await expect(page).toHaveURL(new RegExp(path));
		}
	});
});
