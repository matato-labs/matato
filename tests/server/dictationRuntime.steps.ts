import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { After, Given, Then, When } from '@cucumber/cucumber';
import { fn, spyOn } from 'jest-mock';

import { applicationPaths } from '../../src/server/paths.ts';
import { createRuntime } from '../../src/server/runtime.ts';
import { createBridge } from '../../src/server/security.ts';

interface Dictation {
  directory: string;
  runtime: ReturnType<typeof createRuntime>;
  commands: Array<string>;
}

Given<Dictation>('a single Matato runtime with simulated speech recognition', function () {
  this.directory = mkdtempSync(join(tmpdir(), 'matato-dictation-'));
  this.runtime = createRuntime({
    paths: applicationPaths({
      dataDirectory: this.directory,
      sessionDirectory: join(this.directory, 'sessions'),
    }),
    bridge: createBridge(),
    baseUrl: () => '',
    onError: assert.fail,
    secretStore: { configured: () => true, get: () => 'test-key', set: fn(), delete: fn() },
  });
});

When<Dictation>('I dictate after selecting {string} in settings', async function (harness: string) {
  this.runtime.settings.update({ harness });
  this.commands = [];

  const provider = spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ text: 'draft' }));
  const cli = spyOn(childProcess, 'spawn').mockImplementation((command) => {
    this.commands.push(command);
    throw new Error('CLI unavailable');
  });

  try {
    syncBuiltinESMExports();
    const recording = new File(['audio'], 'voice.webm', { type: 'audio/webm' });
    await this.runtime.speech.transcribe(recording, new AbortController().signal);
  } finally {
    provider.mockRestore();
    cli.mockRestore();
    syncBuiltinESMExports();
  }
});

Then<Dictation>('correction requests only {string}', function (command: string) {
  assert.deepEqual(this.commands, [command]);
});

After<Dictation>({ tags: '@dictationRuntime' }, async function () {
  await this.runtime?.close(Promise.resolve());
  if (this.directory) rmSync(this.directory, { recursive: true, force: true });
});
