import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import type { ResultOf, ScenarioWorld } from '../support/behavior.ts';
import { credentialFixture } from '../support/security/credentialFixture.ts';

async function thePiCredentialChangesThroughVariant(this: ScenarioWorld, variant: string) {
  const defer = this.resources.defer.bind(this.resources);
  const variants = {
    generation: 'generation',
    revocation: 'revocation',
    stop: 'stop',
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const state = variants[variant as keyof typeof variants];

  // Given a real Pi runtime whose issued credential can read the native adapter.
  const fixture = await credentialFixture();
  defer(fixture.close);
  const { services, nativeRead } = fixture;
  const agent = services.agents.create({ name: 'Secret reader' });
  const session = await services.sessions.createForAgent(agent.id);
  await services.sessions.open(session.id);
  const token = fixture.token;
  expect(token.length > 0).toBe(true);
  const key = 'Runtime credential';
  const value = 'testsecret-lifecycle-access';
  services.settings.putSecret({ key, value });
  const read = () =>
    fetch(`${fixture.url}/api/internal/secrets/get`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'x-matato-session': session.id,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ key }),
    });
  nativeRead.mockClear();
  const allowed = await read();
  expect(allowed.status).toBe(200);
  expect(await allowed.json()).toEqual({ key, value });
  expect(allowed.headers.get('cache-control')).toBe('no-store');
  expect(nativeRead).toHaveBeenCalledTimes(1);

  // When the live scope becomes stale, is revoked, or its real worker stops.
  if (state === 'generation') services.bridge.updateGeneration(session.id, 'obsolete-generation');
  else if (state === 'revocation') services.bridge.revoke(session.id);
  else await services.sessions.stop(session.id);
  nativeRead.mockClear();
  const denied = await read();

  // Then denial precedes native access and exposes only a static error.
  expect(denied.status).toBe(state === 'generation' ? 403 : 401);
  expect(await denied.json()).toEqual({
    error:
      state === 'generation' ? 'Source session does not match bridge credential' : 'unauthorized',
  });
  expect(denied.headers.get('cache-control')).toBe('no-store');
  expect(nativeRead).not.toHaveBeenCalled();
  const diagnostics = await fetch(`${fixture.url}/api/ui/diagnostics`);
  expect(diagnostics.status).toBe(200);
  const surfaces = `${await diagnostics.text()}\n${fixture.logs()}`;
  return { token, value, surfaces };
}
When(
  'the Pi credential changes through {string}',
  { timeout: 45000 },
  async function (this: ScenarioWorld, variant: string) {
    this.result = await thePiCredentialChangesThroughVariant.call(this, variant);
  },
);

Then(
  'the old credential fails without a native read',
  { timeout: 45000 },
  async function (this: ResultOf<typeof thePiCredentialChangesThroughVariant>) {
    const { token, value, surfaces } = this.result;

    for (const secret of [token, value]) expect(surfaces.includes(secret)).toBe(false);
  },
);
