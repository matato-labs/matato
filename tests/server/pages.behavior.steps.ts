import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHttpServer } from '../../src/server/httpLifecycle.ts';
import { registerPages } from '../../src/server/pages.ts';
import type { ResultOf, ScenarioWorld } from '../support/behavior.ts';

async function requestAStaticFileWithAUnicodeName(this: ScenarioWorld) {
  const defer = this.resources.defer.bind(this.resources);

  const directory = await mkdtemp(join(tmpdir(), 'matato-pages-'));
  const server = createHttpServer();
  defer(async () => {
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const name = 'Résumé 2026.txt';
  const contents = 'Static file contents';
  await writeFile(join(directory, 'index.html'), '<!doctype html>');
  await writeFile(join(directory, name), contents);
  registerPages(server.app, directory);
  const url = await server.listen(0);

  const response = await fetch(`${url}/${encodeURIComponent(name)}`);
  return { response, contents };
}
When(
  'I request a static file with a Unicode name',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await requestAStaticFileWithAUnicodeName.call(this);
  },
);

Then(
  'Matato serves static files with spaces and Unicode in their URL',
  { timeout: 45000 },
  async function (this: ResultOf<typeof requestAStaticFileWithAUnicodeName>) {
    const { response, contents } = this.result;

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(contents);
  },
);
