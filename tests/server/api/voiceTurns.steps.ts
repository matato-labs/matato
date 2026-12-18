import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { setTimeout as delay } from 'node:timers/promises';

import { webPrompt } from '../../support/sessions/fixtures.ts';
import { promptsFor, snapshot, submitPrompt } from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';
import type { BackendWorld } from './backend.steps.ts';

async function waitFor(check: () => Promise<void>) {
  const deadline = Date.now() + 3000;
  while (true) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(25);
    }
  }
}

interface CallWorld extends BackendWorld, Awaited<ReturnType<typeof createConversation>> {
  call: { id: string };
  path: string;
  parent: string;
  events: Awaited<ReturnType<BackendWorld['bed']['events']>>;
  voice: string;
  next: string;
  turnId: string;
  answer: { turn_id: string; status: string; reply: string };
}

const recap = 'The traveler chose the train. Tickets still need to be booked.';
const speak = { method: 'PUT', json: { message: 'Which train?' } };

async function startCall(world: CallWorld) {
  world.call = await world.bed.json(`${world.parent}/calls`, { method: 'POST' });
  world.path = `/api/ui/sessions/${world.call.id}`;
  world.voice = `${world.path}/voice/${crypto.randomUUID()}`;
  world.next = `${world.path}/voice/${crypto.randomUUID()}`;
}

function submit({ bed, voice }: CallWorld, message: string, url = voice) {
  return bed.request(url, { method: 'PUT', json: { message } });
}

Given<CallWorld>('a written travel conversation', async function () {
  const { bed } = this;
  const { session, agent } = await createConversation(bed);
  this.session = session;
  this.agent = agent;
  this.parent = `/api/ui/sessions/${session.id}`;
});

Given<CallWorld>(
  'a call with Decisions enabled and a different model for writing',
  async function () {
    const { bed, agent, session } = this;
    await bed.json(`/api/ui/agents/${agent.id}`, {
      method: 'PATCH',
      json: { model: 'mock/travel', thinking_level: 'high' },
    });
    await startCall(this);
    const { call } = this;
    expect(call).toMatchObject({ decisions: true });
    bed.pi.configure({
      sessions: { [call.id]: { turns: [{ text: 'Take the U2.' }, { text: recap }] } },
      turns: [{ text: 'Tomorrow.' }],
    });
    const events = await bed.events(session.id);
    await events.waitFor((frame) => frame.type === 'snapshot');
    this.events = events;
  },
);

When<CallWorld>('I ask which train to take by voice', async function () {
  const { bed, parent, path } = this;
  const url = `/voice/${crypto.randomUUID()}`;
  expect((await bed.request(parent + url, speak)).status).toBe(409);
  expect((await bed.request(path + url, speak)).status).toBe(202);
  expect(await bed.json(path + url + '?wait=1')).toMatchObject({ reply: 'Take the U2.' });
});

Then<CallWorld>(
  'only the written conversation is listed and it has no messages',
  async function () {
    const { bed, session, agent, path } = this;
    expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
    expect(await bed.json('/api/ui/sessions')).toMatchObject({
      total: 1,
      sessions: [{ id: session.id }],
    });
    expect(
      await bed.json('/api/ui/sessions', { method: 'POST', json: { agent_id: agent.id } }),
    ).toMatchObject({ session: { id: session.id } });
    expect((await bed.request(`${path}/calls`, { method: 'POST' })).status).toBe(404);
  },
);

When<CallWorld>('I hang up twice', async function () {
  const { bed, path } = this;
  const end = () => bed.request(`${path}/hang-up`, { method: 'POST' });
  expect((await end()).status).toBe(204);
  expect((await end()).status).toBe(204);
});

Then<CallWorld>(
  'the call refuses speech and only its worker produces the summary',
  async function () {
    const { bed, session, call, path, events } = this;
    expect((await bed.request(`${path}/voice/${crypto.randomUUID()}`, speak)).status).toBe(409);
    const update = await events.waitFor(
      (frame) => frame.type === 'snapshot' && frame.view.messages.length === 1,
    );
    expect(update).toMatchObject({
      view: { messages: [{ role: 'custom', content: `**Voice call summary**\n\n${recap}` }] },
    });
    expect(promptsFor(bed, session.id)).toHaveLength(0);
    expect(promptsFor(bed, call.id)).toHaveLength(2);
    const starts = () => bed.pi.records().filter((record) => record.type === 'start');
    expect(starts()).toMatchObject([
      {
        sessionId: call.id,
        args: expect.arrayContaining(['--model', 'openai-codex/gpt-6.2-sol', '--thinking', 'low']),
      },
    ]);
  },
);

Then<CallWorld>('the stopped call cannot be opened or aborted', async function () {
  const { bed, call, path } = this;
  await waitFor(async () => expect((await snapshot(bed, call.id)).view.status).toBe('stopped'));
  expect((await bed.request(`${path}/open`, { method: 'POST' })).status).toBe(409);
  expect(
    (await bed.request(`${path}/command`, { method: 'POST', json: { type: 'abort' } })).status,
  ).toBe(409);
  expect((await snapshot(bed, call.id)).view.status).toBe('stopped');
});

When<CallWorld>('I restart and ask when to book in writing', async function () {
  const { bed, session } = this;
  await bed.restart();
  expect((await snapshot(bed, session.id)).view.messages).toHaveLength(1);
  await submitPrompt(bed, session.id, 'When should I book?');
  await waitFor(async () =>
    expect((await snapshot(bed, session.id)).view.messages).toHaveLength(3),
  );
});

Then<CallWorld>(
  'the written model receives the summary without the spoken exchange',
  async function () {
    const { bed, session } = this;
    const starts = () => bed.pi.records().filter((record) => record.type === 'start');
    expect(starts().at(-1)).toMatchObject({
      sessionId: session.id,
      args: expect.arrayContaining(['--model', 'mock/travel', '--thinking', 'high']),
    });
    const followUp = promptsFor(bed, session.id)[0].message;
    expect(followUp).toContain(recap);
    expect(followUp).not.toContain('Which train?');
    expect(followUp).not.toContain('Take the U2.');
  },
);

Then<CallWorld>('the next written prompt omits the summary', async function () {
  const { bed, session } = this;
  await submitPrompt(bed, session.id, 'Thanks.');
  await waitFor(async () =>
    expect((await snapshot(bed, session.id)).view.messages).toHaveLength(5),
  );
  expect(promptsFor(bed, session.id)[1].message).toBe(webPrompt('Thanks.'));
});

Then<CallWorld>('resetting the travel agent clears the written conversation', async function () {
  const { bed, agent, session } = this;
  expect(
    (await bed.request(`/api/ui/agents/${agent.id}/reset-session`, { method: 'POST' })).status,
  ).toBe(204);
  expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
});

Given<CallWorld>('an empty travel call', async function () {
  await startCall(this);
});

When<CallWorld>('I hang up the travel call', async function () {
  const { bed, call } = this;
  expect(
    (await bed.request(`/api/ui/sessions/${call.id}/hang-up`, { method: 'POST' })).status,
  ).toBe(204);
});

Then<CallWorld>('no worker starts and no summary appears', async function () {
  const { bed, session } = this;
  expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
  expect(bed.pi.records()).toEqual([]);
});

Then<CallWorld>('there are no archived sessions', async function () {
  const { bed } = this;
  expect(await bed.json('/api/ui/sessions?archived=true')).toMatchObject({ total: 0 });
});

Given<CallWorld>('the bot requires approval to book a ticket', async function () {
  const { bed } = this;
  bed.pi.configure({
    turns: [
      {
        hold: true,
        events: [
          { type: 'extension_ui_request', method: 'confirm', title: 'Book now?', id: 'booking' },
        ],
      },
    ],
  });
});

When<CallWorld>(
  'the call rejects a typed prompt and accepts a spoken booking request',
  async function () {
    const { bed, call, path, voice } = this;
    expect(
      (
        await bed.request(`${path}/command`, {
          method: 'POST',
          json: { type: 'prompt', message: 'Typed prompt' },
        })
      ).status,
    ).toBe(409);
    expect(
      (await bed.request(voice, { method: 'PUT', json: { message: 'Book a ticket.' } })).status,
    ).toBe(202);
    await waitFor(async () =>
      expect((await snapshot(bed, call.id)).view.dialog?.id).toBe('booking'),
    );
  },
);

Then<CallWorld>('the booking turn is cancelled', async function () {
  const { bed, call, voice } = this;
  await waitFor(async () => expect((await snapshot(bed, call.id)).view.status).toBe('stopped'));
  expect(await bed.json(voice)).toMatchObject({ status: 'cancelled' });
});

Then<CallWorld>(
  'restarting reports unfinished actions without replaying the booking',
  async function () {
    const { bed, call, session } = this;
    await bed.restart();
    expect(promptsFor(bed, call.id)).toHaveLength(1);
    expect((await snapshot(bed, session.id)).view.messages).toEqual([
      {
        role: 'custom',
        content: expect.stringContaining('unfinished actions'),
        timestamp: expect.any(Number),
      },
    ]);
  },
);

Given<CallWorld>('I have asked in writing to book the trip', async function () {
  const { bed, session, parent } = this;
  bed.pi.configure({
    sessions: { [session.id]: { turns: [{ text: 'Which city?' }, { text: 'Berlin at noon.' }] } },
    turns: [
      {
        hold: true,
        text: 'The booking is confirmed.',
        events: [
          { type: 'tool_execution_start', toolCallId: 'trip', toolName: 'book', args: {} },
          {
            type: 'extension_ui_request',
            id: 'booking',
            method: 'confirm',
            title: 'Confirm booking?',
          },
        ],
      },
      { text: 'At noon.' },
    ],
  });
  const submitted = await bed.request(`${parent}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 'Book the trip.' },
  });
  expect(submitted.status).toBe(204);
  await waitFor(async () => expect((await snapshot(bed, session.id)).view.messages.length).toBe(2));
});

When<CallWorld>('I say Berlin and the booking tool asks for confirmation', async function () {
  const { bed, call } = this;
  const events = await bed.events(call.id);
  const first = await submit(this, 'Berlin.');
  expect(first.status).toBe(202);
  this.turnId = ((await first.json()) as { turn_id: string }).turn_id;
  await events.waitFor((frame) => frame.type === 'change' && !!frame.change.fields?.tool_running);
  events.close();
  await waitFor(async () =>
    expect((await snapshot(bed, call.id)).view.dialog).toMatchObject({
      id: 'booking',
      title: 'Confirm booking?',
    }),
  );
});

Then<CallWorld>('only an identical retry can retrieve the waiting turn', async function () {
  const { bed, voice, next, call, turnId: turn_id } = this;
  const other = await createConversation(bed, { name: 'Other' });
  expect((await bed.request(voice.replace(call.id, other.session.id))).status).toBe(404);
  expect(await bed.json(voice)).toEqual({ turn_id, status: 'waiting' });
  expect(await (await submit(this, 'Berlin.')).json()).toMatchObject({ turn_id });
  expect((await submit(this, 'Other trip')).status).toBe(409);
  expect((await submit(this, 'Yes', next)).status).toBe(409);
  expect((await bed.request(next)).status).toBe(404);
});

Then<CallWorld>('reconnecting still shows the pending approval', async function () {
  const { bed, call } = this;
  const reconnected = await bed.events(call.id);
  expect(await reconnected.waitFor((frame) => frame.type === 'snapshot')).toMatchObject({
    view: { tool_running: true, dialog: { id: 'booking' } },
  });
});

When<CallWorld>('I confirm the booking', async function () {
  const { bed, path } = this;
  const response = await bed.request(`${path}/respond`, {
    method: 'POST',
    json: { type: 'extension_ui_response', id: 'booking', confirmed: true },
  });

  expect(response.status).toBe(204);
});

Then<CallWorld>('the bot completes the original spoken turn', async function () {
  const { bed, call, voice, turnId: turn_id } = this;
  await waitFor(async () => expect((await snapshot(bed, call.id)).view.status).toBe('settled'));
  const { view } = await snapshot(bed, call.id);
  expect(view.dialog).toBeNull();
  expect(view.messages.at(-1)).toMatchObject({
    role: 'assistant',
    content: [{ type: 'text', text: 'The booking is confirmed.' }],
  });
  const answer = { turn_id, status: 'completed', reply: 'The booking is confirmed.' };
  expect(await bed.json(voice + '?wait=1')).toEqual(answer);
  this.answer = answer;
});

When<CallWorld>(
  'I ask for the departure time by voice and a summary in writing',
  async function () {
    const { bed, next, session } = this;
    expect((await submit(this, 'When do we leave?', next)).status).toBe(202);
    expect(await bed.json(next + '?wait=1')).toMatchObject({
      status: 'completed',
      reply: 'At noon.',
    });
    await submitPrompt(bed, session.id, 'Summarize in text.');
    await waitFor(async () =>
      expect((await snapshot(bed, session.id)).view.messages.length).toBe(4),
    );
  },
);

Then<CallWorld>('only the first spoken prompt includes the written history', async function () {
  const { bed, session, call } = this;
  const spoken = (message: string) =>
    `[MATATO_PI_HOST_CONTEXT]\n{"origin":"web","voice":true}\n[/MATATO_PI_HOST_CONTEXT]\n\n${message}`;
  expect(promptsFor(bed, session.id).map((command) => command.message)).toEqual([
    webPrompt('Book the trip.'),
    webPrompt('Summarize in text.'),
  ]);
  const prompts = promptsFor(bed, call.id).map((command) => command.message);
  expect(prompts[0]).toContain('"voice":true,"writtenHistory":');
  expect(prompts[0]).toContain('Book the trip.');
  expect(prompts[0]).toContain('Which city?');
  expect(prompts[0]).toMatch(/Berlin\.$/);
  expect(prompts[1]).toBe(spoken('When do we leave?'));
});

Then<CallWorld>('the written messages and voice receipt survive a restart', async function () {
  const { bed, session, voice, answer } = this;
  const completed = await snapshot(bed, session.id);
  await bed.restart();
  expect((await snapshot(bed, session.id)).view.messages).toEqual(completed.view.messages);
  expect(await bed.json(voice)).toEqual(answer);
});
