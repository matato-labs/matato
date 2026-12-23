import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { After, Given, Then, When } from '@cucumber/cucumber';

interface ReleaseWorld {
  directory: string;
  output: string;
}

function run(directory: string, program: string, ...args: Array<string>) {
  return execFileSync(program, args, {
    cwd: directory,
    encoding: 'utf8',
    stdio: 'pipe',
    env: {
      HOME: directory,
      PATH: `${directory}:${process.env.PATH}`,
      GIT_ALLOW_PROTOCOL: 'file',
      GIT_CONFIG_NOSYSTEM: '1',
    },
  });
}

After({ tags: '@releaseVersion' }, function (this: ReleaseWorld) {
  if (this.directory) rmSync(this.directory, { recursive: true, force: true });
});

Given('a release repository with a feature after v1.2.3', function (this: ReleaseWorld) {
  const directory = mkdtempSync(join(tmpdir(), 'matato-release-'));
  this.directory = directory;

  mkdirSync(join(directory, 'scripts'));
  for (const file of ['scripts/release.sh', 'scripts/semanticRelease.mjs', 'release.config.mjs']) {
    copyFileSync(file, join(directory, file));
  }

  symlinkSync(resolve('node_modules'), join(directory, 'node_modules'));
  writeFileSync(join(directory, 'npm'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });

  const git = (...args: Array<string>) => run(directory, 'git', ...args);

  git('init', '-b', 'main');
  git('config', 'user.name', 'Release Test');
  git('config', 'user.email', 'release@example.com');
  git('commit', '--allow-empty', '-m', 'chore(test): initial release');
  git('tag', 'v1.2.3');
  git('commit', '--allow-empty', '-m', 'feat(cli): add a command');
  git('clone', '--bare', '.', 'origin.git');
  git('remote', 'add', 'origin', `file://${directory}/origin.git`);
});

When('I preview the local release version', function (this: ReleaseWorld) {
  this.output = run(this.directory, 'bash', 'scripts/release.sh', 'version');
});

Then('the release command prints only {string}', function (this: ReleaseWorld, version: string) {
  assert.equal(this.output, `${version}\n`);
});

Then('the only release tag is still {string}', function (this: ReleaseWorld, tag: string) {
  assert.equal(run(this.directory, 'git', 'tag'), `${tag}\n`);
});
