import { Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { dirname } from 'node:path';

import { apiResult, redactIdentity } from '../../../src/server/mcp/result.ts';

Then(
  'the MCP preview for {string} hides credentials across its byte limit',
  async (path: string) => {
    const token = 'private-bridge-credential';
    const session = 'private-worker-session';
    const prefix = 'x'.repeat(15_990);
    const ctx = {
      request: async () => new Response(prefix + token + session + ' end'),
      redact: redactIdentity(token, session),
    };
    const result = await apiResult(ctx, 'GET', path);
    const item = result.content[0];
    assert.equal(item.type, 'text');
    const preview = item.text.split('\n')[0];
    if (path === 'internal/agents') {
      assert.equal(preview, prefix + '[redacted]');
      return;
    }

    const file = item.text.match(
      /Read redacted response: (.+\/pi-channel-[\w-]+\/response\.txt)\./,
    )?.[1];
    assert.ok(file);
    try {
      assert.equal(preview, prefix + '[redacted]');
      assert.equal(await readFile(file, 'utf8'), prefix + '[redacted][redacted] end');
    } finally {
      await rm(dirname(file), { recursive: true, force: true });
    }
  },
);
