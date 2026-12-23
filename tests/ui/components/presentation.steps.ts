import { When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';

import type { DomWorld } from '../dom.steps.ts';

const base = '/api/ui/presentations/12345678-1234-1234-1234-123456789abc/';

When<DomWorld>('the agent replies with a screenshot and an HTML presentation', function () {
  const content = `[shot](${base}shot.jpg)\n\n[demo](${base}demo.html)`;
  this.ui.openConversation({ status: 'settled', messages: [{ role: 'assistant', content }] });
});

Then<DomWorld>('the screenshot appears inline with a download link', function () {
  assert.equal(
    this.ui.screen.getByRole('img', { name: 'shot.jpg' }).getAttribute('src'),
    base + 'shot.jpg',
  );
  assert.equal(
    this.ui.screen.getByRole('link', { name: 'Download shot.jpg' }).getAttribute('href'),
    base + 'shot.jpg?download=1',
  );
});

Then<DomWorld>('the prototype only runs after I open its sandboxed preview', async function () {
  assert.equal(document.querySelector('iframe'), null);
  await this.ui.click('Preview');
  const frame = this.ui.screen.getByTitle('demo.html');
  assert.equal(frame.getAttribute('sandbox'), 'allow-scripts');
  assert.equal(frame.getAttribute('src'), base + 'demo.html');
  await this.ui.click('Hide preview');
  assert.equal(document.querySelector('iframe'), null);
});

When<DomWorld>('the agent replies with an audio track and a video', function () {
  const content = `[audio](${base}My%20song.MP3)\n\n[video](${base}clip.mp4)`;
  this.ui.openConversation({ status: 'settled', messages: [{ role: 'assistant', content }] });
});

Then<DomWorld>('both media players have playback controls', function () {
  const audio = this.ui.screen.getByLabelText('My song.MP3');
  assert.equal(audio.localName, 'audio');
  assert.equal(audio.getAttribute('src'), base + 'My%20song.MP3');
  assert.ok(audio.hasAttribute('controls'));

  const video = this.ui.screen.getByLabelText('clip.mp4');
  assert.equal(video.localName, 'video');
  assert.equal(video.getAttribute('src'), base + 'clip.mp4');
  assert.ok(video.hasAttribute('controls'));
});
