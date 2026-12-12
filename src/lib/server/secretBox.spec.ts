import { describe, expect, it } from 'vitest';
import { canStoreSecrets, openSecret, sealSecret } from './secretBox';

describe('secretBox', () => {
	it('can store secrets in the offline demo', () => {
		expect(canStoreSecrets()).toBe(true);
	});

	it('round-trips a secret', () => {
		const sealed = sealSecret('client-secret-value');
		expect(openSecret(sealed)).toBe('client-secret-value');
	});

	it('uses a versioned base64url format', () => {
		expect(sealSecret('x')).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
	});

	it('uses a fresh IV for every seal', () => {
		expect(sealSecret('same')).not.toBe(sealSecret('same'));
	});

	it('handles unicode and empty secrets', () => {
		expect(openSecret(sealSecret('Grüße 🌯'))).toBe('Grüße 🌯');
		expect(openSecret(sealSecret(''))).toBe('');
	});

	it('rejects an unknown format', () => {
		expect(() => openSecret('not-sealed')).toThrow('Unknown secret format');
		expect(() => openSecret('v2.a.b')).toThrow('Unknown secret format');
	});

	it('rejects tampered ciphertext (GCM authentication)', () => {
		const sealed = sealSecret('do not change me');
		const [version, iv, body] = sealed.split('.');
		const flipped = body.slice(0, -4) + (body.endsWith('AAAA') ? 'BBBB' : 'AAAA');
		expect(() => openSecret(`${version}.${iv}.${flipped}`)).toThrow();
	});
});
