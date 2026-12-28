import type { SessionRecord, SessionView, Snapshot } from '../../../src/shared/apiTypes.ts';
export function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return { id: 'trip', name: 'Berlin weekend', agent_id: 1, status: 'settled', ...overrides };
}

export function view(overrides: Partial<SessionView> = {}): SessionView {
  return { status: 'settled', messages: [], ...overrides };
}

export function populatedView(overrides: Partial<SessionView> = {}): SessionView {
  return view({
    messages: [
      { role: 'user', content: 'Plan a weekend in Berlin.' },
      {
        role: 'assistant',
        content:
          '## Berlin weekend\n\n- Visit **Museum Island**.\n- Walk in Tiergarten.\n\n[City guide](https://example.com/berlin)',
      },
    ],
    ...overrides,
  });
}

export function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return { sequence: 1, metadata: session(), view: populatedView(), ...overrides };
}
