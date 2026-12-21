import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { After, Given, Then, When } from '@cucumber/cucumber';

import { applicationPaths } from '../../src/server/paths.ts';

interface Scenario {
  applicationHome?: string;
  applicationPaths?: ReturnType<typeof applicationPaths>;
}

Given('an empty home for application data', function (this: Scenario) {
  this.applicationHome = mkdtempSync(join(tmpdir(), 'matato-paths-'));
});

Given('an existing directory at {string}', function (this: Scenario, relativePath: string) {
  mkdirSync(join(this.applicationHome!, relativePath), { recursive: true });
});

Given('an existing database at {string}', function (this: Scenario, relativePath: string) {
  const database = join(this.applicationHome!, relativePath);
  mkdirSync(dirname(database), { recursive: true });
  writeFileSync(database, '');
});

function resolvePaths(home: string, dataDirectory?: string) {
  const { HOME, NODE_ENV } = process.env;
  process.env.HOME = home;
  process.env.NODE_ENV = 'test';

  try {
    return applicationPaths({ dataDirectory });
  } finally {
    if (HOME === undefined) delete process.env.HOME;
    else process.env.HOME = HOME;
    if (NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = NODE_ENV;
  }
}

When('Matato resolves its default data paths', function (this: Scenario) {
  this.applicationPaths = resolvePaths(this.applicationHome!);
});

When(
  'Matato resolves its data paths for {string}',
  function (this: Scenario, relativePath: string) {
    this.applicationPaths = resolvePaths(
      this.applicationHome!,
      join(this.applicationHome!, relativePath),
    );
  },
);

Then(
  'Matato uses {string} with database {string}',
  function (this: Scenario, folder: string, file: string) {
    const data = join(this.applicationHome!, folder);
    assert.equal(this.applicationPaths?.data, data);
    assert.equal(this.applicationPaths?.database, join(data, file));
  },
);

After(function (this: Scenario) {
  if (this.applicationHome) rmSync(this.applicationHome, { recursive: true, force: true });
});
