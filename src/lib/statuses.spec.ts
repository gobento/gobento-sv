import { describe, expect, it, vi } from 'vitest';

// The status maps only carry icon components for decoration; stub the icon
// modules so the vocabulary can be tested without compiling Svelte.
vi.mock('~icons/fluent/clock-24-regular', () => ({ default: { name: 'IconClock' } }));
vi.mock('~icons/fluent/checkmark-circle-24-regular', () => ({
	default: { name: 'IconCheckmarkCircle' }
}));
vi.mock('~icons/fluent/dismiss-circle-24-regular', () => ({
	default: { name: 'IconDismissCircle' }
}));
vi.mock('~icons/fluent/warning-24-regular', () => ({ default: { name: 'IconWarning' } }));

import {
	ACCOUNT_TYPE,
	COMPLAINT_STATUS,
	GIFT_STATUS,
	PAYMENT_METHOD,
	PICKUP_STATUS,
	RESERVATION_STATUS,
	SETTLEMENT_STATUS,
	VERIFICATION_STATUS,
	statusMeta,
	type StatusMeta
} from './statuses.js';

const maps: [string, Record<string, StatusMeta>][] = [
	['RESERVATION_STATUS', RESERVATION_STATUS],
	['SETTLEMENT_STATUS', SETTLEMENT_STATUS],
	['VERIFICATION_STATUS', VERIFICATION_STATUS],
	['COMPLAINT_STATUS', COMPLAINT_STATUS],
	['PICKUP_STATUS', PICKUP_STATUS],
	['GIFT_STATUS', GIFT_STATUS],
	['ACCOUNT_TYPE', ACCOUNT_TYPE],
	['PAYMENT_METHOD', PAYMENT_METHOD]
];

describe('status vocabulary', () => {
	it.each(maps)('%s has non-empty labels and tones for every entry', (_name, map) => {
		for (const [status, meta] of Object.entries(map)) {
			expect(status.length).toBeGreaterThan(0);
			expect(meta.label.length).toBeGreaterThan(0);
			expect(meta.tone.length).toBeGreaterThan(0);
		}
	});
});

describe('RESERVATION_STATUS', () => {
	it('labels and tones every reservation state', () => {
		expect(RESERVATION_STATUS).toMatchObject({
			active: { label: 'Active', tone: 'primary' },
			claimed: { label: 'Claimed', tone: 'success' },
			completed: { label: 'Completed', tone: 'neutral' },
			expired: { label: 'Expired', tone: 'error' }
		});
	});

	it('only decorates claimed with an icon', () => {
		expect(RESERVATION_STATUS.claimed.icon).toBeDefined();
		expect(RESERVATION_STATUS.active.icon).toBeUndefined();
		expect(RESERVATION_STATUS.expired.icon).toBeUndefined();
	});
});

describe('SETTLEMENT_STATUS', () => {
	it('labels and tones every payout state', () => {
		expect(SETTLEMENT_STATUS).toMatchObject({
			pending: { label: 'Pending', tone: 'warning' },
			processing: { label: 'Processing', tone: 'info' },
			paid: { label: 'Paid', tone: 'success' },
			partially_paid: { label: 'Partially Paid', tone: 'warning' },
			failed: { label: 'Failed', tone: 'error' }
		});
	});

	it('gives every payout state an icon', () => {
		for (const meta of Object.values(SETTLEMENT_STATUS)) {
			expect(meta.icon).toBeDefined();
		}
	});
});

describe('VERIFICATION_STATUS', () => {
	it('shows verified accounts as approved', () => {
		expect(VERIFICATION_STATUS.verified).toMatchObject({ label: 'Approved', tone: 'success' });
	});

	it('covers pending and rejected', () => {
		expect(VERIFICATION_STATUS.pending).toMatchObject({ label: 'Pending', tone: 'warning' });
		expect(VERIFICATION_STATUS.rejected).toMatchObject({ label: 'Rejected', tone: 'error' });
	});
});

describe('COMPLAINT_STATUS', () => {
	it('distinguishes open from resolved', () => {
		expect(COMPLAINT_STATUS.open).toMatchObject({ label: 'Open', tone: 'warning' });
		expect(COMPLAINT_STATUS.resolved).toMatchObject({ label: 'Resolved', tone: 'success' });
	});
});

describe('PICKUP_STATUS', () => {
	it('uses friendly labels for the pickup workflow', () => {
		expect(PICKUP_STATUS).toMatchObject({
			pending: { label: 'Pending', tone: 'warning' },
			accepted: { label: 'Scheduled', tone: 'primary' },
			completed: { label: 'Collected', tone: 'success' },
			declined: { label: 'Declined', tone: 'error' },
			cancelled: { label: 'Called off', tone: 'muted' }
		});
	});
});

describe('GIFT_STATUS', () => {
	it('uses friendly labels for recurring gifts', () => {
		expect(GIFT_STATUS).toMatchObject({
			proposed: { label: 'Awaiting charity', tone: 'warning' },
			active: { label: 'Active', tone: 'success' },
			paused: { label: 'Paused', tone: 'neutral' },
			declined: { label: 'Declined', tone: 'error' },
			ended: { label: 'Ended', tone: 'muted' }
		});
	});
});

describe('ACCOUNT_TYPE', () => {
	it('labels every account type, naming employees "Staff"', () => {
		expect(ACCOUNT_TYPE).toMatchObject({
			user: { label: 'User', tone: 'neutral' },
			business: { label: 'Business', tone: 'primary' },
			charity: { label: 'Charity', tone: 'secondary' },
			moderator: { label: 'Moderator', tone: 'accent' },
			admin: { label: 'Admin', tone: 'error' },
			employee: { label: 'Staff', tone: 'info' }
		});
	});
});

describe('PAYMENT_METHOD', () => {
	it('labels bank transfer and USDT', () => {
		expect(PAYMENT_METHOD).toMatchObject({
			iban: { label: 'Bank Transfer', tone: 'primary' },
			usdt: { label: 'USDT', tone: 'accent' }
		});
	});
});

describe('statusMeta', () => {
	it('returns the mapped metadata for a known status', () => {
		expect(statusMeta(RESERVATION_STATUS, 'claimed')).toBe(RESERVATION_STATUS.claimed);
		expect(statusMeta(PAYMENT_METHOD, 'usdt')).toEqual({ label: 'USDT', tone: 'accent' });
	});

	it('falls back to a muted badge with the raw status for unknown values', () => {
		expect(statusMeta(RESERVATION_STATUS, 'cancelled')).toEqual({
			label: 'cancelled',
			tone: 'muted'
		});
	});

	it('keeps the raw value visible for empty or odd statuses', () => {
		expect(statusMeta(RESERVATION_STATUS, '')).toEqual({ label: '', tone: 'muted' });
		expect(statusMeta(RESERVATION_STATUS, 'ACTIVE')).toEqual({ label: 'ACTIVE', tone: 'muted' });
		expect(statusMeta(RESERVATION_STATUS, 'active ')).toEqual({
			label: 'active ',
			tone: 'muted'
		});
	});

	it('does not leak an icon into the fallback', () => {
		expect(statusMeta(SETTLEMENT_STATUS, 'refunded').icon).toBeUndefined();
	});

	it('works with an empty map', () => {
		expect(statusMeta({}, 'anything')).toEqual({ label: 'anything', tone: 'muted' });
	});
});
