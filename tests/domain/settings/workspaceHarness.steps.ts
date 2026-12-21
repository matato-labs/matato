import assert from 'node:assert/strict';

import { After, Given, Then, When } from '@cucumber/cucumber';

import {
  createSettingsService,
  type ResolvedSettings,
  type SettingsService,
} from '../../../src/domain/settings/index.ts';
import { openDatabase, type AppDatabase } from '../../../src/storage/database.ts';
import { createSettingsRepository } from '../../../src/storage/settingsRepository.ts';

interface SettingsWorld {
  database: AppDatabase;
  settings: SettingsService;
  resolved: ResolvedSettings;
}

After<SettingsWorld>({ tags: '@modelOverrides' }, function () {
  this.database?.close();
});

Given<SettingsWorld>(
  'the {string} harness uses {string}',
  function (harness: string, model: string) {
    this.database = openDatabase(':memory:');
    this.settings = createSettingsService({
      repository: createSettingsRepository(this.database),
      secretStore: {
        configured: () => false,
        get: () => null,
        set: () => assert.fail(),
        delete: () => assert.fail(),
      },
    });

    this.settings.update({ harness, model });
  },
);

When<SettingsWorld>('a bot requests model {string} with high thinking', function (model: string) {
  this.resolved = this.settings.resolve({ model, thinking_level: 'high' });
});

Then<SettingsWorld>('its effective model is {string} with high thinking', function (model: string) {
  assert.equal(this.resolved.harness, this.settings.get().harness);
  assert.equal(this.resolved.model, model);
  assert.equal(this.resolved.thinking_level, 'high');
});
