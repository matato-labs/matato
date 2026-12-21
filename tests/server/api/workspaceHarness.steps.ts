import assert from 'node:assert/strict';

import { Then, When } from '@cucumber/cucumber';

import type { Configuration } from '../../../src/shared/apiTypes.ts';
import type { BackendWorld } from './backend.steps.ts';

async function save({ bed }: BackendWorld, harness: string, model?: string) {
  const response = await bed.request('/api/ui/settings', {
    method: 'PATCH',
    json: model === undefined ? { harness } : { harness, model },
  });

  return response.status;
}

async function configuration({ bed }: BackendWorld) {
  const settings = await bed.json<{ configuration: Configuration }>('/api/ui/settings');

  return settings.configuration;
}

When<BackendWorld>('I save workspace harness {string}', async function (harness: string) {
  assert.equal(await save(this, harness), 204);
});

When<BackendWorld>(
  'I save workspace harness {string} with model {string}',
  async function (harness: string, model: string) {
    assert.equal(await save(this, harness, model), 204);
  },
);

When<BackendWorld>('I restart the workspace backend', async function () {
  await this.bed.restart();
});

Then<BackendWorld>(
  'workspace harness {string} with model {string} is rejected',
  async function (harness: string, model: string) {
    assert.equal(await save(this, harness, model), 422);
  },
);

Then<BackendWorld>('the workspace uses {string} without a model', async function (harness: string) {
  const current = await configuration(this);

  assert.equal(current.harness, harness);
  assert.equal(current.model, null);
});

Then<BackendWorld>(
  'the workspace uses {string} with model {string}',
  async function (harness: string, model: string) {
    const current = await configuration(this);

    assert.equal(current.harness, harness);
    assert.equal(current.model, model);
  },
);
