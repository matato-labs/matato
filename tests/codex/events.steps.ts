import assert from 'node:assert/strict';

import { Given, Then, When } from '@cucumber/cucumber';

import { CodexEvents } from '../../src/codex/events.ts';
import type { Message, PiEvent } from '../../src/domain/sessions/index.ts';

type World = { codexEvents: CodexEvents; received: Array<PiEvent> };

function finalMessage(world: World): Message {
  const event = world.received.at(-3);
  assert(event?.type === 'message_end');
  assert.equal(event.message.role, 'assistant');
  return event.message;
}

Given('a Codex turn event translator', function (this: World) {
  this.received = [];
  this.codexEvents = new CodexEvents((event) => this.received.push(event));
});

When('Codex reports a retryable error', function (this: World) {
  this.codexEvents.notify('error', { willRetry: true, error: { message: 'Temporary failure' } });
});

When('Codex streams an answer in two parts', function (this: World) {
  for (const delta of ['All ', 'done'])
    this.codexEvents.notify('item/agentMessage/delta', { itemId: 'reply', delta });
});

Then('the session receives both answer deltas in order', function (this: World) {
  assert.deepEqual(
    this.received,
    ['All ', 'done'].map((delta) => ({
      type: 'message_update',
      assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta },
    })),
  );
});

When('Codex reports the completed answer and its usage', function (this: World) {
  this.codexEvents.notify('item/completed', {
    item: { type: 'agentMessage', id: 'reply', text: 'All done' },
  });
  this.codexEvents.notify('thread/tokenUsage/updated', {
    tokenUsage: {
      total: { totalTokens: 999 },
      last: { inputTokens: 10, cachedInputTokens: 4, outputTokens: 2, totalTokens: 12 },
    },
  });
});

When('Codex ends the turn with status {word}', function (this: World, status: string) {
  const error = status === 'failed' ? { message: 'Model unavailable' } : null;
  this.codexEvents.notify('turn/completed', { turn: { status, error } });
});

Then('the final assistant message contains one answer with token usage', function (this: World) {
  const message = finalMessage(this);
  assert.deepEqual(message.content, [{ type: 'text', text: 'All done' }]);
  assert.deepEqual(message.usage, {
    input: 6,
    cacheRead: 4,
    cacheWrite: 0,
    output: 2,
    totalTokens: 12,
  });
});

Then('the Codex turn settles once with stop reason {word}', function (this: World, reason: string) {
  assert.equal(finalMessage(this).stopReason, reason);
  assert.deepEqual(this.received.slice(-2), [{ type: 'agent_end' }, { type: 'agent_settled' }]);
  assert.equal(this.received.filter((event) => event.type === 'agent_settled').length, 1);
});

When('Codex runs a failing command with streamed output', function (this: World) {
  const item = { type: 'commandExecution', id: 'cmd', command: 'ls missing', cwd: '/work' };
  this.codexEvents.notify('item/started', { item });
  for (const delta of ['Not ', 'found'])
    this.codexEvents.notify('item/commandExecution/outputDelta', { itemId: item.id, delta });
  this.codexEvents.notify('item/completed', { item: { ...item, exitCode: 1 } });
});

Then(
  'the session receives the command, partial output and failed tool result',
  function (this: World) {
    const [call, start, , update, end, result] = this.received;
    assert(call.type === 'message_end');
    assert.equal(call.message.stopReason, 'toolUse');
    assert.deepEqual(start, {
      type: 'tool_execution_start',
      toolCallId: 'cmd',
      toolName: 'bash',
      args: { command: 'ls missing', cwd: '/work' },
    });
    assert(update.type === 'tool_execution_update');
    assert.deepEqual(update.partialResult?.content, [{ type: 'text', text: 'Not found' }]);
    assert(end.type === 'tool_execution_end');
    assert.equal(end.isError, true);
    assert.deepEqual(end.result, update.partialResult);
    assert(result.type === 'message_end');
    assert.equal(result.message.role, 'toolResult');
    assert.equal(result.message.toolCallId, 'cmd');
  },
);

When('Codex reports a terminal error followed by a disconnect', function (this: World) {
  this.codexEvents.notify('error', { willRetry: false, error: { message: 'Quota exceeded' } });
  this.codexEvents.fail('Disconnected');
});

Then('the final Codex assistant error is {string}', function (this: World, message: string) {
  assert.equal(finalMessage(this).errorMessage, message);
});
