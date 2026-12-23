import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import type { DomWorld } from '../dom.steps.ts';

function attachmentPicker() {
  return document.querySelector<HTMLInputElement>('input[type="file"]')!;
}

function attachmentList(ui: DomWorld['ui']) {
  return ui.screen.getByRole('list', { name: 'Attached files' });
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
  const list = attachmentList(this.ui);

  expect(list.children).toHaveLength(2);
  for (const item of list.children) {
    expect(item.textContent).toContain('JPG · 16 MiB');
  }

  expect(screen.getByRole('button', { name: 'Remove first.jpg' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Remove second.jpg' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Remove note.txt' })).toBeNull();
});

Then<DomWorld>('the composer reports the 32 MiB combined limit for the note', function () {
  expect(this.ui.screen.getByRole('alert').textContent).toBe(
    'note.txt: Attachments exceed 32 MiB together.',
  );
});

When<DomWorld>('I attach a PDF and a spreadsheet in the composer', async function () {
  this.ui.openConversation();

  await this.ui.user.upload(attachmentPicker(), [
    new File([new Uint8Array(1536)], 'Report.pdf'),
    new File(['a,b'], 'Costs.csv'),
  ]);
});

Then<DomWorld>('each attachment shows its type and size', function () {
  const items = attachmentList(this.ui).children;

  expect(items[0]?.textContent).toContain('Report.pdf');
  expect(items[0]?.textContent).toContain('PDF · 1.5 KiB');
  expect(items[0]?.querySelector('svg.lucide-file-text')).toBeTruthy();
  expect(items[1]?.textContent).toContain('Costs.csv');
  expect(items[1]?.textContent).toContain('CSV · 3 B');
  expect(items[1]?.querySelector('svg.lucide-file-spreadsheet')).toBeTruthy();
});

When<DomWorld>('I remove {string} from the composer', async function (name: string) {
  await this.ui.user.click(this.ui.screen.getByRole('button', { name: `Remove ${name}` }));
});

Then<DomWorld>('only the spreadsheet remains in the attachment list', function () {
  const list = attachmentList(this.ui);

  expect(list.children).toHaveLength(1);
  expect(list.textContent).toContain('Costs.csv');
});

// Single-pixel GIFs with different foreground colors.
const blackGif = 'R0lGODlhAQABAPAAAAAAAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
const whiteGif = 'R0lGODlhAQABAPAAAP///wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';

function gifFile(name: string, data: string) {
  return new File([Buffer.from(data, 'base64')], name, { type: 'image/gif' });
}

When<DomWorld>('I attach a black GIF and a white GIF in the composer', async function () {
  this.ui.openConversation();

  await this.ui.user.upload(attachmentPicker(), [
    gifFile('black.gif', blackGif),
    gifFile('white.gif', whiteGif),
  ]);
});

Then<DomWorld>('each photo shows its own thumbnail', async function () {
  const items = attachmentList(this.ui).children;

  await this.ui.waitFor(() => {
    expect(items[0]?.querySelector('img')?.src).toBe(`data:image/gif;base64,${blackGif}`);
    expect(items[1]?.querySelector('img')?.src).toBe(`data:image/gif;base64,${whiteGif}`);
  });
});

Then<DomWorld>('only the white GIF thumbnail remains', async function () {
  const list = attachmentList(this.ui);

  expect(list.children).toHaveLength(1);
  expect(list.textContent).toContain('white.gif');
  await this.ui.waitFor(() => {
    expect(list.querySelector('img')?.src).toBe(`data:image/gif;base64,${whiteGif}`);
  });
});

When<DomWorld>('the white GIF fails to load', function () {
  const list = attachmentList(this.ui);

  this.ui.fireEvent.error(list.querySelector('img')!);
});

Then<DomWorld>('its image placeholder appears', function () {
  const list = attachmentList(this.ui);

  expect(list.querySelector('img')).toBeNull();
  expect(list.querySelector('svg.lucide-file-image')).toBeTruthy();
});

Then<DomWorld>('the composer attachment list disappears', function () {
  expect(this.ui.screen.queryByRole('list', { name: 'Attached files' })).toBeNull();
});
