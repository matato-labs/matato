import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import type { DomWorld } from '../dom.steps.ts';

function attachmentPicker() {
  return document.querySelector<HTMLInputElement>('input[type="file"]')!;
}

When<DomWorld>('I attach two 16 MiB photos in the composer', async function () {
  this.ui.openConversation();
  const photo = new Uint8Array(16 * 1024 * 1024);
  await this.ui.user.upload(attachmentPicker(), [
    new File([photo], 'first.jpg'),
    new File([photo], 'second.jpg'),
  ]);
});

When<DomWorld>('I try to attach a one-byte note', async function () {
  await this.ui.user.upload(attachmentPicker(), new File(['a'], 'note.txt'));
});

Then<DomWorld>('only the two photos remain attached', function () {
  const { screen } = this.ui;
  expect(screen.getByRole('button', { name: 'Remove first.jpg' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Remove second.jpg' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Remove note.txt' })).toBeNull();
});

Then<DomWorld>('the composer reports the 32 MiB combined limit for the note', function () {
  expect(this.ui.screen.getByRole('alert').textContent).toBe(
    'note.txt: Attachments exceed 32 MiB together.',
  );
});
