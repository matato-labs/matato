import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { createConversation } from '../../support/conversation.ts';
import type { BackendWorld } from './backend.steps.ts';

interface AttachmentWorld extends BackendWorld {
  upload: Response;
}

When<AttachmentWorld>(
  /^I submit two 16 MiB photos together( with a one-byte note)?$/,
  { timeout: 15000 },
  async function (note?: string) {
    const { session } = await createConversation(this.bed);
    const photo = Buffer.alloc(16 * 1024 * 1024);
    photo.set([0xff, 0xd8, 0xff]);
    const data = photo.toString('base64');
    const attachments = [
      { name: 'first.jpg', data },
      { name: 'second.jpg', data },
    ];

    if (note) attachments.push({ name: 'note.txt', data: 'YQ==' });

    this.upload = await this.bed.request(`/api/ui/sessions/${session.id}/command`, {
      method: 'POST',
      json: { type: 'prompt', message: '', attachments },
    });
  },
);

Then<AttachmentWorld>('the photo upload succeeds', function () {
  expect(this.upload.status).toBe(204);
});

Then<AttachmentWorld>('the upload is rejected for exceeding 32 MiB together', async function () {
  expect(this.upload.status).toBe(422);
  expect(await this.upload.json()).toMatchObject({ error: 'Attachments exceed 32 MiB together.' });
});
