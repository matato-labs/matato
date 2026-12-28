import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import type { JsonObject } from '../../../src/domain/sessions/types.ts';
import type { SessionPage, SessionRecord } from '../../../src/shared/apiTypes.ts';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import { snapshot, submitPrompt } from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';
import { eventually } from '../../support/eventually.ts';

async function renamePinArchiveAndRestoreAConversation(this: ScenarioWorld) {
  const { bed } = this;

  // Given two sessions and a completed conversation to preserve.
  const { agent, session } = await createConversation(bed);
  const other = await createConversation(bed, { name: 'Other itinerary' });
  bed.pi.configure({ sessions: { [session.id]: { turns: [{ text: 'Saved itinerary.' }] } } });
  await submitPrompt(bed, session.id);
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.messages).toHaveLength(2),
  );
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.status).toBe('settled'),
  );
  const saved = await snapshot(bed, session.id);
  const path = `/api/ui/sessions/${session.id}`;
  const pinnedAt = '2026-01-02T12:00:00.000Z';
  const archivedAt = '2026-01-03T12:00:00.000Z';

  // When metadata changes, searches use the trimmed name and pins control ordering.
  const renamed = await bed.json<{ session: SessionRecord }>(path, {
    method: 'PATCH',
    json: { name: "  Berlin's %_ weekend  ", pinned_at: pinnedAt },
  });
  expect(renamed.session).toMatchObject({
    name: "Berlin's %_ weekend",
    pinned_at: pinnedAt,
    archived_at: null,
  });
  expect((await bed.json<SessionPage>('/api/ui/sessions')).sessions.map((item) => item.id)).toEqual(
    [session.id, other.session.id],
  );
  expect(
    (
      await bed.json<SessionPage>(
        `/api/ui/sessions?agent_id=${agent.id}&search=${encodeURIComponent(" BERLIN'S %_ ")}`,
      )
    ).sessions,
  ).toEqual([renamed.session]);
  expect(
    (await bed.json<SessionPage>(`/api/ui/sessions?agent_id=${other.agent.id}&search=Berlin`))
      .total,
  ).toBe(0);
  const invalidEdits: Array<JsonObject> = [
    { name: null },
    { name: ' ' },
    { pinned_at: 'invalid' },
    { name: 'Must not commit', archived_at: 'invalid' },
  ];
  for (const json of invalidEdits) {
    expect((await bed.request(path, { method: 'PATCH', json })).status).toBe(422);
    expect((await snapshot(bed, session.id)).metadata).toEqual(renamed.session);
  }
  const archived = await bed.json<{ session: SessionRecord }>(path, {
    method: 'PATCH',
    json: { archived_at: archivedAt },
  });
  expect(archived.session.archived_at).toBe(archivedAt);
  expect((await bed.json<SessionPage>('/api/ui/sessions')).sessions.map((item) => item.id)).toEqual(
    [other.session.id],
  );
  expect(
    (
      await bed.json<SessionPage>(
        `/api/ui/sessions?archived=true&agent_id=${agent.id}&search=weekend`,
      )
    ).sessions,
  ).toEqual([archived.session]);
  expect((await bed.request(path, { method: 'DELETE' })).status).toBe(409);

  // Then restart preserves the archive; unarchive restores only catalog visibility.
  await bed.restart();
  const restored = await snapshot(bed, session.id);
  expect(restored.metadata).toMatchObject({
    name: "Berlin's %_ weekend",
    pinned_at: pinnedAt,
    archived_at: archivedAt,
  });
  expect(restored.view.messages).toEqual(saved.view.messages);
  expect(
    (await bed.json<SessionPage>('/api/ui/sessions?archived=true')).sessions.map((item) => item.id),
  ).toEqual([session.id]);
  const unarchived = await bed.json<{ session: SessionRecord }>(path, {
    method: 'PATCH',
    json: { pinned_at: null, archived_at: null },
  });
  return { unarchived, bed, agent, session, saved };
}
When(
  'I rename pin archive and restore a conversation',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await renamePinArchiveAndRestoreAConversation.call(this);
  },
);

Then(
  'session rename pin archive and unarchive persist without losing history or bypassing catalog filters',
  { timeout: 45000 },
  async function (this: ResultOf<typeof renamePinArchiveAndRestoreAConversation>) {
    const { unarchived, bed, agent, session, saved } = this.result;

    expect(unarchived.session).toMatchObject({
      name: "Berlin's %_ weekend",
      pinned_at: null,
      archived_at: null,
    });
    expect((await bed.json<SessionPage>('/api/ui/sessions?archived=true')).total).toBe(0);
    expect((await bed.json<SessionPage>(`/api/ui/sessions?agent_id=${agent.id}`)).sessions).toEqual(
      [unarchived.session],
    );
    expect((await snapshot(bed, session.id)).view.messages).toEqual(saved.view.messages);
  },
);

async function pageAndFilterALargeSessionCatalog(this: ScenarioWorld) {
  const { bed } = this;

  // Given more sessions than one catalog page, created only through public APIs.
  const conversations = await Promise.all(
    Array.from({ length: 51 }, (_, index) =>
      createConversation(bed, { name: `Page trip ${index}` }),
    ),
  );
  const pinned = conversations[0].session;
  expect(
    (
      await bed.request(`/api/ui/sessions/${pinned.id}`, {
        method: 'PATCH',
        json: { pinned_at: '2026-01-01T00:00:00.000Z' },
      })
    ).status,
  ).toBe(200);

  // When traversing the boundary, every session appears exactly once.
  const first = await bed.json<SessionPage>('/api/ui/sessions');
  const second = await bed.json<SessionPage>('/api/ui/sessions?page=2');
  const beyond = await bed.json<SessionPage>('/api/ui/sessions?page=3');
  expect(first).toMatchObject({ total: 51, page: 1, page_size: 50 });
  expect(first.sessions).toHaveLength(50);
  expect(first.sessions[0].id).toBe(pinned.id);
  expect(second).toMatchObject({ total: 51, page: 2, page_size: 50 });
  expect(second.sessions).toHaveLength(1);
  expect(beyond).toEqual({ sessions: [], total: 51, page: 3, page_size: 50 });
  expect([...first.sessions, ...second.sessions].map((item) => item.id).sort()).toEqual(
    conversations.map(({ session }) => session.id).sort(),
  );
  expect(await bed.json<SessionPage>('/api/ui/sessions?page=1')).toEqual(first);
  expect(await bed.json<SessionPage>('/api/ui/sessions?search=no-matching-session&page=2')).toEqual(
    { sessions: [], total: 0, page: 2, page_size: 50 },
  );
  expect(await bed.json<SessionPage>('/api/ui/sessions?search=Page%20trip%200&page=2')).toEqual({
    sessions: [],
    total: 1,
    page: 2,
    page_size: 50,
  });

  // Then malformed page and filter inputs fail without launching Pi or changing the catalog.
  for (const query of [
    'page=0',
    'page=-1',
    'page=1.5',
    'page=1e2',
    'page=1&page=2',
    'page=9007199254740992',
    'agent_id=1.5',
    'agent_id=9007199254740992',
    'archived=maybe',
  ]) {
    expect((await bed.request(`/api/ui/sessions?${query}`)).status).toBe(422);
  }
  return { bed, first };
}
When(
  'I page and filter a large session catalog',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await pageAndFilterALargeSessionCatalog.call(this);
  },
);

Then(
  'session catalog pagination has stable fifty-item boundaries and rejects invalid filters',
  { timeout: 45000 },
  async function (this: ResultOf<typeof pageAndFilterALargeSessionCatalog>) {
    const { bed, first } = this.result;

    expect(await bed.json<SessionPage>('/api/ui/sessions')).toEqual(first);
    expect(bed.pi.records()).toEqual([]);
  },
);
