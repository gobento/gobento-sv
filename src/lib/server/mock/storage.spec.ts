import { afterEach, describe, expect, it } from 'vitest';
import {
	getMockFile,
	logoSvg,
	mockFileKeys,
	mockFileUrl,
	photoSvg,
	putMockFile,
	resetMockStorage
} from './storage';

afterEach(() => resetMockStorage());

describe('mock file storage', () => {
	it('stores and reads files by key', () => {
		putMockFile('mock/a.svg', { body: '<svg/>', contentType: 'image/svg+xml' });
		expect(getMockFile('mock/a.svg')).toEqual({ body: '<svg/>', contentType: 'image/svg+xml' });
		expect(mockFileKeys()).toEqual(['mock/a.svg']);
	});

	it('overwrites an existing key', () => {
		putMockFile('k', { body: 'one', contentType: 'text/plain' });
		putMockFile('k', { body: 'two', contentType: 'text/plain' });
		expect(getMockFile('k')?.body).toBe('two');
		expect(mockFileKeys()).toHaveLength(1);
	});

	it('returns undefined for unknown keys', () => {
		expect(getMockFile('missing')).toBeUndefined();
	});

	it('clears everything on reset', () => {
		putMockFile('a', { body: 'a', contentType: 'text/plain' });
		putMockFile('b', { body: 'b', contentType: 'text/plain' });
		resetMockStorage();
		expect(mockFileKeys()).toEqual([]);
	});

	it('builds the public URL for a key', () => {
		expect(mockFileUrl('mock/logo.svg')).toBe('/api/mock-file/mock/logo.svg');
	});
});

describe('generated artwork', () => {
	const ICON = '<svg viewBox="0 0 32 32"><path d="M0 0h32v32H0z"/></svg>';

	it('makes a square logo with the icon nested once', () => {
		const svg = logoSvg(ICON, 200);
		expect(svg).toContain('width="96" height="96"');
		expect(svg.match(/<svg/g)).toHaveLength(2);
		expect(svg).toContain('<path d="M0 0h32v32H0z"/>');
	});

	it('makes a wide photo with a gradient', () => {
		const svg = photoSvg(ICON, 30);
		expect(svg).toContain('width="800" height="480"');
		expect(svg).toContain('<linearGradient');
		expect(svg.match(/<svg/g)).toHaveLength(2);
	});
});
