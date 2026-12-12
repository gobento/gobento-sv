import { describe, expect, it } from 'vitest';
import { sendEmailWithAttachment } from './sendMailWithAttachments';

describe('sendEmailWithAttachment', () => {
	it('skips SMTP in offline mode', async () => {
		await expect(
			sendEmailWithAttachment('customer@example.com', 'Receipt', 'Thanks', Buffer.from('%PDF'))
		).resolves.toBeUndefined();
	});
});
