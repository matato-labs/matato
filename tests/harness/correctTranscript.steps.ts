import { spawn } from 'node:child_process';

import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { correctTranscript } from '../../src/harness/correctTranscript.ts';

type Correction = {
  client: AbortController;
  result: Promise<string>;
};

const wrapper = `
  require('node:child_process').spawn(process.execPath, [
    '-e', "process.stdout.write('ready'); setTimeout(() => {}, 3000)"
  ], { stdio: ['ignore', 'inherit', 'ignore'] });
`;

Given<Correction>('a Pi wrapper has started a worker that inherits its output', async function () {
  this.client = new AbortController();
  await new Promise<void>((ready, reject) => {
    this.result = correctTranscript(
      'draft',
      this.client.signal,
      'pi',
      (_command, _args, options) => {
        const child = spawn(process.execPath, ['-e', wrapper], options);
        child.once('error', reject);
        child.stdout.once('data', () => ready());
        return child;
      },
    );
  });
});

When<Correction>('I cancel transcript correction', function () {
  this.client.abort();
});

Then<Correction>(
  'correction reports cancellation before the worker closes its output',
  { timeout: 1000 },
  async function () {
    await expect(this.result).rejects.toBe(this.client.signal.reason);
  },
);
