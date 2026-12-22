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
  draft: string;
  rewriteFlag?: string;
}

Given<Dictation>('the dictation rewrite flag is {string}', function (value: string) {
  if (value !== 'unset') this.rewriteFlag = value;
});

Given<Dictation>('a single Matato runtime with simulated speech recognition', function () {
  this.directory = mkdtempSync(join(tmpdir(), 'matato-dictation-'));
  const previous = process.env.MATATO_DICTATION_REWRITE;
  try {
    if (this.rewriteFlag === undefined) delete process.env.MATATO_DICTATION_REWRITE;
    else process.env.MATATO_DICTATION_REWRITE = this.rewriteFlag;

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
  } finally {
    if (previous === undefined) delete process.env.MATATO_DICTATION_REWRITE;
    else process.env.MATATO_DICTATION_REWRITE = previous;
  }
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
    this.draft = await this.runtime.speech.transcribe(recording, new AbortController().signal);
  } finally {
    provider.mockRestore();
    cli.mockRestore();
    syncBuiltinESMExports();
  }
});

Then<Dictation>('dictation returns the original draft without starting a harness', function () {
  assert.equal(this.draft, 'draft');
  assert.deepEqual(this.commands, []);
});

Then<Dictation>('correction requests only {string}', function (command: string) {
  assert.deepEqual(this.commands, [command]);
});

After<Dictation>({ tags: '@dictationRuntime' }, async function () {
  await this.runtime?.close(Promise.resolve());
  if (this.directory) rmSync(this.directory, { recursive: true, force: true });
});
