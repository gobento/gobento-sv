import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendNotification } from './notifications';

afterEach(() => vi.restoreAllMocks());

describe('sendNotification', () => {
	it('skips the network in offline mode and still reports success', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const sent = await sendNotification('topic', { title: 'Hello', message: 'World' });
		expect(sent).toBe(true);
		expect(fetchSpy).not.toHaveBeenCalled();
	});
});
