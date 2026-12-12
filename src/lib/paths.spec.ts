import { describe, expect, it } from 'vitest';
import { withSearch } from './paths.js';

describe('withSearch', () => {
	it('returns the path unchanged for empty params', () => {
		expect(withSearch('/discover', {})).toBe('/discover');
		expect(withSearch('/discover', new URLSearchParams())).toBe('/discover');
	});

	it('appends a single query parameter', () => {
		expect(withSearch('/discover', { q: 'pizza' })).toBe('/discover?q=pizza');
	});

	it('preserves record insertion order', () => {
		expect(withSearch('/offers', { category: 'bakery', sort: 'price' })).toBe(
			'/offers?category=bakery&sort=price'
		);
	});

	it('accepts URLSearchParams', () => {
		expect(withSearch('/offers', new URLSearchParams({ category: 'bakery' }))).toBe(
			'/offers?category=bakery'
		);
	});

	it('keeps repeated keys from URLSearchParams', () => {
		const params = new URLSearchParams([
			['tag', 'vegan'],
			['tag', 'gluten-free']
		]);
		expect(withSearch('/discover', params)).toBe('/discover?tag=vegan&tag=gluten-free');
	});

	it('url-encodes special characters', () => {
		expect(withSearch('/discover', { q: 'a b&c=d' })).toBe('/discover?q=a+b%26c%3Dd');
	});

	it('url-encodes unicode', () => {
		expect(withSearch('/discover', { q: 'café 🥐' })).toBe('/discover?q=caf%C3%A9+%F0%9F%A5%90');
	});

	it('keeps empty values as an empty assignment', () => {
		expect(withSearch('/discover', { q: '' })).toBe('/discover?q=');
	});

	it('works on nested paths', () => {
		expect(withSearch('/admin/accounts', { page: '2' })).toBe('/admin/accounts?page=2');
	});

	it('does not mutate the given params', () => {
		const params = new URLSearchParams({ a: '1' });
		withSearch('/discover', params);
		expect(params.toString()).toBe('a=1');
	});
});
