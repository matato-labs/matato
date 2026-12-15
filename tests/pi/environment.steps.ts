import { Given, Then, When, type DataTable } from '@cucumber/cucumber';
import { expect } from 'expect';

import { safeChildEnvironment } from '../../src/pi/environment.ts';

type Environment = {
  parent: Record<string, string>;
  child: ReturnType<typeof safeChildEnvironment>;
};

Given('the parent environment contains', function (this: Environment, entries: DataTable) {
  this.parent = entries.rowsHash();
});

When(
  'the host prepares a Pi child with these bridge settings',
  function (this: Environment, settings: DataTable) {
    this.child = safeChildEnvironment(this.parent, settings.rowsHash());
  },
);

Then('the Pi child receives exactly', function (this: Environment, entries: DataTable) {
  expect(this.child).toEqual(entries.rowsHash());
});
