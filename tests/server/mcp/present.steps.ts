import { After, Before, Given, When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { present } from '../../../src/server/mcp/present.ts';
import type { McpContext, McpResult } from '../../../src/server/mcp/types.ts';

interface PresentWorld {
  root?: string;
  empty?: boolean;
  context: McpContext;
  result: McpResult;
  oversized: McpResult;
}

const jpeg = Buffer.from([255, 216, 255, 217]);

Before<PresentWorld>('@present', async function () {
  const root = await mkdtemp(join(tmpdir(), 'matato-present-'));
  this.root = root;
  this.context = {
    agentId: 1,
    requestId: 'present',
    signal: new AbortController().signal,
    paths: { workspace: root, data: root, memory: root },
    redact: (text) => text,
    request: () => assert.fail('Unexpected browser request'),
  };
});

Given<PresentWorld>('the browser captures no image bytes', function () {
  this.empty = true;
});

When<PresentWorld>('the agent presents the current browser viewport', async function () {
  const data = this.empty ? '' : jpeg.toString('base64');
  this.context.request = async (method, path, body) => {
    assert.equal(method, 'POST');
    assert.equal(path, 'internal/browser/tools');
    assert.deepEqual(body, { name: 'browser_take_screenshot', arguments: {} });
    return Response.json({ content: [{ type: 'image', mimeType: 'image/jpeg', data }] });
  };

  this.result = await present.execute({ path: 'browser:viewport' }, this.context);
});

When<PresentWorld>('the agent presents a missing workspace file', async function () {
  this.result = await present.execute({ path: 'absent.txt' }, this.context);
});

Then<PresentWorld>('the screenshot link points to a copy of the captured JPEG', async function () {
  const item = this.result.content[0];
  assert.equal(item.type, 'text');
  assert.equal(this.result.isError, false);
  const match =
    /^\[screenshot.jpg\]\(\/api\/ui\/presentations\/([a-f0-9-]+)\/screenshot.jpg\)$/.exec(
      item.text,
    );
  assert.ok(match);
  assert.deepEqual(
    await readFile(join(this.root!, 'presentations', match[1], 'screenshot.jpg')),
    jpeg,
  );
});

Then<PresentWorld>(
  'nothing is saved and the agent receives {string}',
  async function (reason: string) {
    assert.equal(this.result.isError, true);
    assert.deepEqual(this.result.content, [{ type: 'text', text: reason }]);
    assert.deepEqual(await readdir(this.root!), []);
  },
);

After<PresentWorld>('@present', async function () {
  if (this.root) await rm(this.root, { recursive: true, force: true });
});

When<PresentWorld>(
  'the agent shares same-name files of 32 MiB and one byte more concurrently',
  async function () {
    const share = async (directory: string, size: number) => {
      const folder = join(this.root!, directory);
      await mkdir(folder);
      const path = join(folder, 'data.bin');
      await writeFile(path, '');
      await truncate(path, size);
      return present.execute({ path }, this.context);
    };

    const limit = 32 * 1024 * 1024;
    [this.result, this.oversized] = await Promise.all([
      share('first', limit),
      share('second', limit + 1),
    ]);
  },
);

Then<PresentWorld>('only the file exactly at the limit is shared', async function () {
  assert.equal(this.result.isError, false);
  assert.equal(this.oversized.isError, true);
  const folder = join(this.root!, 'presentations');
  const ids = await readdir(folder);
  assert.equal(ids.length, 1);
  assert.equal((await stat(join(folder, ids[0], 'data.bin'))).size, 32 * 1024 * 1024);
});
