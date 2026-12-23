import { After, When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { present } from '../../../src/server/mcp/present.ts';

interface ScreenshotWorld {
  root?: string;
  link: string;
}

const jpeg = Buffer.from([255, 216, 255, 217]);

When<ScreenshotWorld>('the agent presents the current browser viewport', async function () {
  const root = await mkdtemp(join(tmpdir(), 'matato-shot-'));
  this.root = root;
  const result = await present.execute(
    { path: 'browser:viewport' },
    {
      agentId: 1,
      requestId: 'shot',
      signal: new AbortController().signal,
      paths: { workspace: root, data: root, memory: root },
      redact: (text) => text,
      async request(method, path, body) {
        assert.equal(method, 'POST');
        assert.equal(path, 'internal/browser/tools');
        assert.deepEqual(body, { name: 'browser_take_screenshot', arguments: {} });
        return Response.json({
          content: [{ type: 'image', mimeType: 'image/jpeg', data: jpeg.toString('base64') }],
        });
      },
    },
  );
  const item = result.content[0];
  assert.equal(item.type, 'text');
  this.link = item.text;
});

Then<ScreenshotWorld>(
  'the screenshot link points to a copy of the captured JPEG',
  async function () {
    const match =
      /^\[screenshot.jpg\]\(\/api\/ui\/presentations\/([a-f0-9-]+)\/screenshot.jpg\)$/.exec(
        this.link,
      );
    assert.ok(match);
    assert.deepEqual(
      await readFile(join(this.root!, 'presentations', match[1], 'screenshot.jpg')),
      jpeg,
    );
  },
);

After<ScreenshotWorld>('@screenshot', async function () {
  if (this.root) await rm(this.root, { recursive: true, force: true });
});
