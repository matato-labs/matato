import { When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';
import { mkdir, writeFile, symlink } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { BackendWorld } from './backend.steps.ts';
import type { connectMcp, ToolResult } from '../../support/pi/mcp.ts';

interface PresentationWorld extends BackendWorld {
  mcp: Awaited<ReturnType<typeof connectMcp>>;
  href: string;
  result: ToolResult;
}

function workspace(world: BackendWorld) {
  return join(world.bed.environment.HOME!, '.config', 'matato-dev', 'workspace');
}

async function presentFile(world: PresentationWorld, path: string) {
  const link = await world.mcp.call('present', { path });
  const match = /^\[([^\]]+)\]\((\/api\/ui\/presentations\/[a-f0-9-]+\/([^)]+))\)$/.exec(link);
  assert.ok(match, link);
  assert.equal(match[1], basename(path));
  assert.equal(match[3], encodeURIComponent(basename(path)));
  return match[2];
}

When<PresentationWorld>(
  'the agent presents an HTML file and then changes the original',
  async function () {
    const path = join(workspace(this), 'my demo.html');
    await writeFile(path, '<p>Café</p>');
    this.href = await presentFile(this, path);
    await writeFile(path, '<p>Second</p>');
  },
);

Then<PresentationWorld>(
  'the presented HTML keeps its original contents in a script sandbox',
  async function () {
    const response = await this.bed.request(this.href);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '<p>Café</p>');
    assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.match(
      response.headers.get('content-security-policy')!,
      /^sandbox allow-scripts; default-src 'none'/,
    );
  },
);

Then<PresentationWorld>('the HTML download is an attachment', async function () {
  const response = await this.bed.request(this.href + '?download=1');
  assert.match(
    response.headers.get('content-disposition')!,
    /^attachment; filename\*=UTF-8''my%20demo.html$/,
  );
  assert.equal(await response.text(), '<p>Café</p>');
});

When<PresentationWorld>(
  'the agent presents a symlink to a file outside the workspace',
  async function () {
    const target = join(this.bed.root, 'private.txt');
    await writeFile(target, 'private');
    await symlink(target, join(workspace(this), 'link'));
    this.result = await this.mcp.rpc('tools/call', {
      name: 'present',
      arguments: { path: 'link' },
    });
  },
);

Then<PresentationWorld>('the presentation fails without returning a link', function () {
  assert.equal(this.result.isError, true);
  assert.doesNotMatch(this.result.content[0].text, /presentations|private/);
});

When<PresentationWorld>(
  'the agent presents a nested file named {string}',
  async function (name: string) {
    const directory = join('reports', 'drafts');
    await mkdir(join(workspace(this), directory), { recursive: true });
    const path = join(directory, name);
    await writeFile(join(workspace(this), path), 'draft');
    this.href = await presentFile(this, path);
  },
);

Then<PresentationWorld>('the presentation is served as a binary attachment', async function () {
  const response = await this.bed.request(this.href);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream');
  assert.match(response.headers.get('content-disposition')!, /^attachment;/);
  assert.equal(await response.text(), 'draft');
});

When<PresentationWorld>('the agent presents a video file', async function () {
  await writeFile(join(workspace(this), 'clip.mp4'), '0123456789');
  this.href = await presentFile(this, 'clip.mp4');
});

Then<PresentationWorld>(
  'a video player can request a byte range of the presentation',
  async function () {
    const response = await this.bed.request(this.href, { headers: { range: 'bytes=2-5' } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-type'), 'video/mp4');
    assert.equal(await response.text(), '2345');
  },
);
