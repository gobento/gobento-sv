import { expect, test, type Page } from '@playwright/test';

/**
 * Layout sweep: every main screen must fit its viewport without horizontal
 * overflow, at phone and desktop widths. `scrollWidth > innerWidth` is the
 * measurable symptom of the usual culprits (wide tables, min-content grid
 * tracks, absolutely positioned helpers escaping their container).
 */

/** Positive means the page is wider than the viewport. */
const overflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function signIn(page: Page, role: string, next: string): Promise<void> {
	await page.goto(`/auth/login/demo?as=${role}&next=${encodeURIComponent(next)}`);
	await page.waitForURL((url) => url.pathname === next);
}

interface Screen {
	label: string;
	path: string;
	role?: string;
}

const screens: Screen[] = [
	{ label: 'login', path: '/auth/login' },
	{ label: 'about', path: '/about' },
	{ label: 'changelog', path: '/changelog' },
	{ label: 'discover', path: '/discover', role: 'user' },
	{ label: 'map', path: '/map', role: 'user' },
	{ label: 'reservations', path: '/reservations', role: 'user' },
	{ label: 'favorites', path: '/favorites', role: 'user' },
	{ label: 'impact', path: '/impact', role: 'user' },
	{ label: 'profile', path: '/profile', role: 'user' },
	{ label: 'profile edit', path: '/profile/edit', role: 'user' },
	{ label: 'dashboard', path: '/dashboard', role: 'business' },
	{ label: 'offers', path: '/offers', role: 'business' },
	{ label: 'new offer', path: '/offers/new', role: 'business' },
	{ label: 'analytics', path: '/analytics', role: 'business' },
	{ label: 'locations', path: '/locations', role: 'business' },
	{ label: 'new location', path: '/locations/new', role: 'business' },
	{ label: 'team', path: '/team', role: 'business' },
	{ label: 'shift', path: '/shift', role: 'business' },
	{ label: 'transactions', path: '/transactions', role: 'business' },
	{ label: 'complaints', path: '/complaints', role: 'business' },
	{ label: 'donations', path: '/donations', role: 'charity' },
	{ label: 'admin', path: '/admin', role: 'admin' },
	{ label: 'admin accounts', path: '/admin/accounts', role: 'admin' },
	{ label: 'admin payments', path: '/admin/payments', role: 'admin' },
	{ label: 'admin telemetry', path: '/admin/telemetry', role: 'admin' },
	{ label: 'moderation', path: '/moderation', role: 'moderator' }
];

const viewports = [
	{ label: 'phone', width: 360, height: 800 },
	{ label: 'desktop', width: 1280, height: 800 }
];

for (const viewport of viewports) {
	test.describe(`layout at ${viewport.width}px`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height } });

		for (const screen of screens) {
			test(`${screen.label} has no horizontal overflow`, async ({ page }) => {
				if (screen.role) await signIn(page, screen.role, screen.path);
				else await page.goto(screen.path);
				await page.waitForLoadState('load');

				// Let lazy content settle, then check; retry while animations run.
				await expect.poll(() => overflow(page), { timeout: 10_000 }).toBeLessThan(1);
			});
		}
	});
}
