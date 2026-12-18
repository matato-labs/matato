import type { Agent, SessionRecord } from '../../src/shared/apiTypes.ts';
import type { TestBed } from './testBed.ts';

export async function createConversation(
  bed: TestBed,
  overrides: { name?: string; instructions?: string } = {},
) {
  const { agent } = await bed.json<{ agent: Agent }>('/api/ui/agents', {
    method: 'POST',
    json: { name: 'Travel planner', instructions: 'Plan trips.', ...overrides },
  });
  const { session } = await bed.json<{ session: SessionRecord }>('/api/ui/sessions', {
    method: 'POST',
    json: { agent_id: agent.id },
  });
  return { agent, session };
}
