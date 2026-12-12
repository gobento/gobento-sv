import { describe, expect, it } from 'vitest';
import {
	TAB_BAR_SLOTS,
	activePath,
	homeFor,
	navigationFor,
	safeRedirectPath,
	splitForTabBar,
	type AccountType,
	type NavItem
} from './navigation.js';

const ACCOUNT_TYPES: AccountType[] = [
	'user',
	'business',
	'charity',
	'employee',
	'moderator',
	'admin'
];

describe('navigationFor', () => {
	it('returns the customer navigation for users', () => {
		expect(navigationFor('user').map((item) => item.path)).toEqual([
			'/discover',
			'/reservations',
			'/favorites',
			'/profile'
		]);
	});

	it.each(ACCOUNT_TYPES)('returns a non-empty, well-formed menu for %s', (accountType) => {
		const items = navigationFor(accountType);
		expect(items.length).toBeGreaterThan(0);
		for (const item of items) {
			expect(item.path.startsWith('/')).toBe(true);
			expect(item.label.length).toBeGreaterThan(0);
			expect(item.icon.length).toBeGreaterThan(0);
		}
	});

	it.each([null, undefined, '', 'nonsense', 'USER', 'admin '])(
		'falls back to the user menu for %j',
		(accountType) => {
			expect(navigationFor(accountType)).toEqual(navigationFor('user'));
		}
	);

	it('is case-sensitive', () => {
		expect(navigationFor('Admin')).toEqual(navigationFor('user'));
	});

	it('gives every account type a profile entry pointing at settings', () => {
		for (const accountType of ACCOUNT_TYPES) {
			const items = navigationFor(accountType);
			expect(items.some((item) => item.path === '/profile')).toBe(true);
		}
	});

	it('returns the shared menu array rather than rebuilding it', () => {
		expect(navigationFor('user')).toBe(navigationFor('user'));
	});

	it('puts the customer tab bar favourites in the first slots', () => {
		expect(navigationFor('user')[0]).toMatchObject({ path: '/discover', icon: 'discover' });
		expect(navigationFor('user')[1]).toMatchObject({ path: '/reservations', icon: 'bag' });
	});
});

describe('homeFor', () => {
	it.each([
		['user', '/discover'],
		['business', '/dashboard'],
		['charity', '/donations'],
		['employee', '/shift'],
		['moderator', '/moderation'],
		['admin', '/admin']
	] as const)('%s lands on %s', (accountType, expected) => {
		expect(homeFor(accountType)).toBe(expected);
	});

	it.each([null, undefined, 'unknown'])('falls back to the user home for %j', (accountType) => {
		expect(homeFor(accountType)).toBe('/discover');
	});

	it('always returns the first navigation entry', () => {
		for (const accountType of ACCOUNT_TYPES) {
			expect(homeFor(accountType)).toBe(navigationFor(accountType)[0].path);
		}
	});
});

describe('activePath', () => {
	const items: NavItem[] = [
		{ path: '/admin', label: 'Overview', icon: 'home' },
		{ path: '/admin/accounts', label: 'Accounts', icon: 'person' },
		{ path: '/admin/accounts/invite', label: 'Invite', icon: 'person' },
		{ path: '/moderation', label: 'Moderation', icon: 'shield' },
		{ path: '/profile', label: 'Settings', icon: 'settings' }
	];

	it('matches an exact path', () => {
		expect(activePath(items, '/moderation')).toBe('/moderation');
		expect(activePath(items, '/admin')).toBe('/admin');
	});

	it('matches a nested path to its nearest ancestor', () => {
		expect(activePath(items, '/admin/accounts')).toBe('/admin/accounts');
		expect(activePath(items, '/admin/accounts/42')).toBe('/admin/accounts');
		expect(activePath(items, '/admin/accounts/invite/42')).toBe('/admin/accounts/invite');
	});

	it('picks the deepest match when entries overlap', () => {
		expect(activePath(items, '/admin/accounts/42/edit')).toBe('/admin/accounts');
		expect(activePath(items, '/admin/payments')).toBe('/admin');
	});

	it('accepts a trailing slash as a segment boundary', () => {
		expect(activePath(items, '/admin/accounts/')).toBe('/admin/accounts');
	});

	it('does not match on a partial segment', () => {
		expect(activePath(items, '/administrator')).toBeNull();
		expect(activePath(items, '/admin-accounts')).toBeNull();
		expect(activePath(items, '/moderators')).toBeNull();
	});

	it('returns null when nothing matches', () => {
		expect(activePath(items, '/')).toBeNull();
		expect(activePath(items, '')).toBeNull();
		expect(activePath(items, '/discover')).toBeNull();
	});

	it('returns null for an empty menu', () => {
		expect(activePath([], '/admin')).toBeNull();
	});

	it('is not confused by duplicate paths', () => {
		const duplicated: NavItem[] = [
			{ path: '/profile', label: 'Profile', icon: 'person' },
			{ path: '/profile', label: 'Settings', icon: 'settings' }
		];
		expect(activePath(duplicated, '/profile')).toBe('/profile');
		expect(activePath(duplicated, '/profile/security')).toBe('/profile');
	});
});

describe('splitForTabBar', () => {
	const item = (index: number): NavItem => ({
		path: `/p${index}`,
		label: `P${index}`,
		icon: 'home'
	});
	const menu = (length: number) => Array.from({ length }, (_, index) => item(index));

	it('keeps short menus entirely in the tab bar', () => {
		expect(splitForTabBar(menu(4))).toEqual({ tabs: menu(4), overflow: [] });
	});

	it('keeps exactly TAB_BAR_SLOTS items in the tab bar', () => {
		const { tabs, overflow } = splitForTabBar(menu(TAB_BAR_SLOTS));
		expect(tabs).toHaveLength(TAB_BAR_SLOTS);
		expect(overflow).toEqual([]);
	});

	it('reserves the last slot for "More" once the menu overflows', () => {
		const items = menu(6);
		const { tabs, overflow } = splitForTabBar(items);
		expect(tabs).toHaveLength(TAB_BAR_SLOTS - 1);
		expect(overflow).toHaveLength(2);
		expect([...tabs, ...overflow]).toEqual(items);
	});

	it('splits the longest menu without losing entries', () => {
		const items = navigationFor('business');
		const { tabs, overflow } = splitForTabBar(items);
		expect(tabs).toHaveLength(TAB_BAR_SLOTS - 1);
		expect(tabs.length + overflow.length).toBe(items.length);
	});

	it('handles an empty menu', () => {
		expect(splitForTabBar([])).toEqual({ tabs: [], overflow: [] });
	});

	it('does not mutate its input', () => {
		const items = menu(8);
		const copy = [...items];
		splitForTabBar(items);
		expect(items).toEqual(copy);
	});

	it('returns slices, not the original array, when it overflows', () => {
		const items = menu(8);
		const { tabs } = splitForTabBar(items);
		expect(tabs).not.toBe(items);
	});
});

describe('safeRedirectPath', () => {
	it.each(['/dashboard', '/', '/a/b?c=d', '/profile#security', '/%2F%2Fevil.example'])(
		'keeps the same-origin path %j',
		(next) => {
			expect(safeRedirectPath(next)).toBe(next);
		}
	);

	it.each([
		null,
		undefined,
		'',
		'dashboard',
		'https://evil.example',
		'http://evil.example/path',
		'//evil.example',
		'///evil.example',
		'/\\evil.example',
		'\\\\evil.example',
		'javascript:alert(1)',
		' /dashboard'
	])('rejects %j', (next) => {
		expect(safeRedirectPath(next)).toBe('/');
	});

	it('uses the provided fallback', () => {
		expect(safeRedirectPath('https://evil.example', '/login')).toBe('/login');
		expect(safeRedirectPath(null, '/login')).toBe('/login');
		expect(safeRedirectPath('/dashboard', '/login')).toBe('/dashboard');
	});

	it('rejects backslashes anywhere in the path', () => {
		expect(safeRedirectPath('/dashboard\\..\\..\\evil')).toBe('/');
	});

	it('treats a lone slash as valid', () => {
		expect(safeRedirectPath('/')).toBe('/');
	});
});
