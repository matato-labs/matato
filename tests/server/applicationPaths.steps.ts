import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { After, Given, Then, When } from '@cucumber/cucumber';

import { applicationPaths } from '../../src/server/paths.ts';

interface Scenario {
  applicationHome?: string;
  applicationPaths?: ReturnType<typeof applicationPaths>;
}

Given('an empty home for application data', function (this: Scenario) {
  this.applicationHome = mkdtempSync(join(tmpdir(), 'matato-paths-'));
});

function resolvePaths(home: string, environment: string, dataDirectory?: string) {
  const { HOME, NODE_ENV } = process.env;
  process.env.HOME = home;
  process.env.NODE_ENV = environment;

  try {
    return applicationPaths({ dataDirectory });
  } finally {
    if (HOME === undefined) delete process.env.HOME;
    else process.env.HOME = HOME;
    if (NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = NODE_ENV;
  }
}

When(
  'Matato resolves its default data paths in {string}',
  function (this: Scenario, environment: string) {
    this.applicationPaths = resolvePaths(this.applicationHome!, environment);
  },
);

When(
  'Matato resolves its data paths for {string}',
  function (this: Scenario, relativePath: string) {
    this.applicationPaths = resolvePaths(
      this.applicationHome!,
      'PROD',
      join(this.applicationHome!, relativePath),
    );
  },
);

Then('Matato uses {string} for data and workspace', function (this: Scenario, folder: string) {
  const data = join(this.applicationHome!, folder);
  assert.equal(this.applicationPaths?.data, data);
  assert.equal(this.applicationPaths?.workspace, join(data, 'workspace'));
  assert.equal(this.applicationPaths?.database, join(data, 'matato.sqlite3'));
});

After(function (this: Scenario) {
  if (this.applicationHome) rmSync(this.applicationHome, { recursive: true, force: true });
});
