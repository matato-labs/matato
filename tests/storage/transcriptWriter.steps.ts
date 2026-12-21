import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { After, Given, Then, When } from '@cucumber/cucumber';

import { readTranscript } from '../../src/storage/transcriptReader.ts';
import { transcriptWriter } from '../../src/storage/transcriptWriter.ts';

type TranscriptWorld = { root: string; path: string };

Given<TranscriptWorld>('a Pi transcript ending without a newline', function () {
  this.root = mkdtempSync(join(tmpdir(), 'transcript-'));
  this.path = join(this.root, 'session.jsonl');

  const header = { type: 'session', id: 'existing', version: 3 };
  const entry = {
    type: 'message',
    id: 'first',
    parentId: null,
    message: { role: 'user', content: 'Hello' },
  };

  writeFileSync(this.path, JSON.stringify(header) + '\n' + JSON.stringify(entry));
});

After<TranscriptWorld>({ tags: '@transcriptWriter' }, function () {
  if (this.root) rmSync(this.root, { recursive: true, force: true });
});

When<TranscriptWorld>('Codex appends a reply to the transcript', function () {
  const writer = transcriptWriter(this.path);

  try {
    writer.append({ type: 'message', message: { role: 'assistant', content: 'Hi' } });
  } finally {
    writer.close();
  }
});

Then<TranscriptWorld>('reopening the transcript restores both messages in order', function () {
  const view = readTranscript(this.path, 'existing', false);

  assert.deepEqual(
    view.messages.map((message) => message.content),
    ['Hello', 'Hi'],
  );
});
