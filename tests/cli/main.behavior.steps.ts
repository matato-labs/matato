import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { existsSync } from 'node:fs';
import type { Snapshot } from '../../src/shared/apiTypes.ts';
import type { ResultOf, ScenarioWorld } from '../support/behavior.ts';
import { eventually } from '../support/eventually.ts';
import { runCli } from '../support/cli.ts';
import { createConversation } from '../support/conversation.ts';

async function askTheCLIForUsageWithVariant(this: ScenarioWorld, variant: string) {
  const defer = this.resources.defer.bind(this.resources);
  const variants = {
    'no arguments': [],
    '--help': ['--help'],
    '-h': ['-h'],
    help: ['help'],
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const args = [...variants[variant as keyof typeof variants]];

  const cli = runCli(args, process.env);
  defer(() => cli.stop());

  const result = await cli.exited;
  return { result, cli };
}
When(
  'I ask the CLI for usage with {string}',
  { timeout: 45000 },
  async function (this: ScenarioWorld, variant: string) {
    this.result = await askTheCLIForUsageWithVariant.call(this, variant);
  },
);

Then(
  'the CLI prints usage without starting the backend',
  { timeout: 45000 },
  async function (this: ResultOf<typeof askTheCLIForUsageWithVariant>) {
    const { result, cli } = this.result;

    expect(result.code).toBe(0);
    expect(cli.stdout).toContain('Usage: matato backend [--tailscale]');
    expect(cli.stdout).not.toContain('listening on');
    expect(cli.stderr).toBe('');
  },
);

async function startTheCLIWithInvalidArgumentsVariant(this: ScenarioWorld, variant: string) {
  const defer = this.resources.defer.bind(this.resources);
  const variants = {
    invalid: ['invalid'],
    'backend --invalid': ['backend', '--invalid'],
    'backend extra': ['backend', 'extra'],
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const args = [...variants[variant as keyof typeof variants]];

  const cli = runCli(args, process.env);
  defer(() => cli.stop());

  const result = await cli.exited;
  return { result, cli };
}
When(
  'I start the CLI with invalid arguments {string}',
  { timeout: 45000 },
  async function (this: ScenarioWorld, variant: string) {
    this.result = await startTheCLIWithInvalidArgumentsVariant.call(this, variant);
  },
);

Then(
  'the CLI rejects the arguments',
  { timeout: 45000 },
  async function (this: ResultOf<typeof startTheCLIWithInvalidArgumentsVariant>) {
    const { result, cli } = this.result;

    expect(result.code).toBe(1);
    expect(cli.stderr).toContain('Invalid command. Run matato --help.');
    expect(cli.stdout).toBe('');
  },
);

async function stopTheCLIDuringAHeldTurn(this: ScenarioWorld) {
  const { bed } = this;

  bed.pi.configure({ turns: [{ hold: true }] });
  const { session } = await createConversation(bed);
  await bed.request(`/api/ui/sessions/${session.id}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 'Keep working.' },
  });
  await eventually(async () =>
    expect((await bed.json<Snapshot>(`/api/ui/sessions/${session.id}/snapshot`)).view.status).toBe(
      'working',
    ),
  );
  const workers = bed.pi.records().filter((record) => record.type === 'start');
  expect(workers).toHaveLength(1);
  expect(bed.cli.stdout).toContain(`Matato listening on ${bed.url}`);

  await bed.cli.stop();

  expect((await bed.cli.exited).code).toBe(0);
  for (const worker of workers) expect(() => process.kill(worker.pid, 0)).toThrow();
  await expect(
    fetch(`${bed.url}/api/ui/agents`, { signal: AbortSignal.timeout(1000) }),
  ).rejects.toThrow();
  await bed.close();
  return { bed };
}
When('I stop the CLI during a held turn', { timeout: 45000 }, async function (this: ScenarioWorld) {
  this.result = await stopTheCLIDuringAHeldTurn.call(this);
});

Then(
  'CLI shutdown closes the listener and terminates an active Pi worker',
  { timeout: 45000 },
  async function (this: ResultOf<typeof stopTheCLIDuringAHeldTurn>) {
    const { bed } = this.result;

    expect(existsSync(bed.root)).toBe(false);
  },
);

async function forciblyTerminateTheBackendProcess(this: ScenarioWorld) {
  const { bed } = this;

  expect(bed.pi.records()).toEqual([]);

  bed.cli.child.kill('SIGKILL');
  return { bed };
}
When(
  'I forcibly terminate the backend process',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await forciblyTerminateTheBackendProcess.call(this);
  },
);

Then(
  'a forced CLI exit reports failure and removes an unowned test bed',
  { timeout: 45000 },
  async function (this: ResultOf<typeof forciblyTerminateTheBackendProcess>) {
    const { bed } = this.result;

    await expect(bed.close()).rejects.toThrow('CLI shutdown failed');
    expect(existsSync(bed.root)).toBe(false);
  },
);
