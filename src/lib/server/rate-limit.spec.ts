import { afterEach, describe, expect, it, vi } from 'vitest';
import { TokenBucket } from './rate-limit';

afterEach(() => vi.useRealTimers());

describe('TokenBucket', () => {
	it('starts full and consumes tokens', () => {
		const bucket = new TokenBucket<string>(3, 60);
		expect(bucket.check('ip', 1)).toBe(true);
		expect(bucket.consume('ip', 3)).toBe(true);
		expect(bucket.consume('ip', 1)).toBe(false);
	});

	it('keeps buckets per key', () => {
		const bucket = new TokenBucket<string>(1, 60);
		expect(bucket.consume('a', 1)).toBe(true);
		expect(bucket.consume('a', 1)).toBe(false);
		expect(bucket.consume('b', 1)).toBe(true);
	});

	it('refills over time up to the maximum', () => {
		vi.useFakeTimers();
		const bucket = new TokenBucket<string>(2, 1);
		expect(bucket.consume('ip', 2)).toBe(true);
		expect(bucket.consume('ip', 1)).toBe(false);
		vi.advanceTimersByTime(1000);
		expect(bucket.check('ip', 1)).toBe(true);
		expect(bucket.consume('ip', 1)).toBe(true);
		vi.advanceTimersByTime(60_000);
		// Never refills past the maximum.
		expect(bucket.consume('ip', 2)).toBe(true);
		expect(bucket.consume('ip', 1)).toBe(false);
	});

	it('rejects a cost larger than the bucket', () => {
		const bucket = new TokenBucket<string>(1, 60);
		expect(bucket.consume('ip', 2)).toBe(false);
	});
});
