import type * as subject from './support/testBed.ts';
import { Given, Then, When } from '@cucumber/cucumber';
import esmock from 'esmock';
import { expect } from 'expect';
import { fn, type Mock } from 'jest-mock';

interface Startup {
  startupError: Error;
  cleanupError: Error;
  stop: Mock<() => Promise<void>>;
  failure: Error;
}

Given('the test bed CLI times out during startup', function (this: Startup) {
  this.startupError = new Error('CLI startup timed out');
  this.stop = fn<() => Promise<void>>();
});

Given('the test bed CLI can stop normally', function (this: Startup) {
  this.stop.mockResolvedValueOnce(undefined);
});

Given('the test bed CLI fails to stop', function (this: Startup) {
  this.cleanupError = new Error('CLI shutdown failed');
  this.stop.mockRejectedValueOnce(this.cleanupError);
});

When('I start the test bed', async function (this: Startup) {
  const { createTestBed } = await esmock.strict<typeof subject>(
    './support/testBed.ts',
    import.meta.url,
    {
      './support/cli.ts': {
        listeningUrl: async () => {
          throw this.startupError;
        },
        runCli: () => ({ child: { exitCode: 1, signalCode: null }, stop: this.stop }),
      },
    },
  );

  let bed;
  try {
    bed = await createTestBed();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    this.failure = error;
    return;
  }

  await bed.close();
  throw new Error('Expected test bed startup to fail');
});

Then('the test bed reports the original startup error', function (this: Startup) {
  expect(this.failure).toBe(this.startupError);
});

Then('the test bed reports the startup and cleanup errors in order', function (this: Startup) {
  expect(this.failure).toMatchObject({
    name: 'AggregateError',
    errors: [this.startupError, this.cleanupError],
  });
});
