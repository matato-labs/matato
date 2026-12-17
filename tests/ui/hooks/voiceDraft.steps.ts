import { mock } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { VoiceDraft } from '../../../src/ui/hooks/voiceDraft.ts';

const audio = new Blob(['speech'], { type: 'audio/wav' });

class VoiceCall {
  readonly draft: VoiceDraft;
  readonly messages: Array<{ text: string; at: number }> = [];
  readonly notices: Array<string | undefined> = [];
  readonly errors: Array<Error> = [];
  readonly checks: Array<string> = [];
  readonly transcripts: Array<string | Promise<string>> = [];
  finishTranscript?: (text: string) => void;
  readonly options: Array<Array<string>> = [];
  resolvePending?: (response: Response) => void;
  pendingSignal?: AbortSignal | null;
  answers: Array<string> = [];

  constructor(enabled: boolean) {
    this.draft = new VoiceDraft(
      {
        update() {},
        fail: (error) => this.errors.push(error),
        send: (text, at) => this.messages.push({ text, at }),
        ignored: (notice) => this.notices.push(notice),
      },
      enabled,
    );
  }

  async request(path: string, init: RequestInit) {
    if (path === '/api/ui/speech/live-transcriptions') {
      return Response.json({ text: await this.transcripts.shift() });
    }
    if (path !== '/api/decisions') throw new Error(`Unexpected voice request: ${path}`);
    const body: { question: string; options: Array<string> } = JSON.parse(String(init.body));
    this.checks.push(body.question);
    this.options.push(body.options);
    const answer = this.answers.shift();
    if (answer !== 'pending') return decision(answer);
    this.pendingSignal = init.signal;
    return new Promise<Response>((resolve) => {
      this.resolvePending = resolve;
    });
  }
}

type VoiceWorld = { call: VoiceCall };

function decision(choice?: string) {
  return choice === 'failure' ? new Response(null, { status: 502 }) : Response.json({ choice });
}

Given(/^live voice with Decisions (on|off)$/, function (this: VoiceWorld, mode: string) {
  this.call = new VoiceCall(mode === 'on');
  mock.timers.enable({ apis: ['setTimeout'] });
  mock.method(globalThis, 'fetch', this.call.request.bind(this.call));
});

After({ tags: '@voiceDraft' }, function (this: VoiceWorld) {
  this.call.draft.cancel();
  mock.timers.reset();
  mock.restoreAll();
  expect(this.call.errors).toEqual([]);
  expect(this.call.transcripts).toEqual([]);
  expect(this.call.answers).toEqual([]);
  for (const options of this.call.options) expect(options).toEqual(['send', 'wait', 'ignore']);
});

Given('Decisions will answer {string}', function (this: VoiceWorld, answers: string) {
  this.call.answers = answers.split(', ');
});

When('the speaker says {string}', async function (this: VoiceWorld, text: string) {
  this.call.transcripts.push(text);
  this.call.draft.segment(audio);
  await setImmediate();
});

When('the last segment is still being transcribed', function (this: VoiceWorld) {
  this.call.transcripts.push(
    new Promise<string>((resolve) => {
      this.call.finishTranscript = resolve;
    }),
  );
  this.call.draft.segment(audio);
});

When('the last transcript arrives as {string}', async function (this: VoiceWorld, text: string) {
  if (!this.call.finishTranscript) throw new Error('No pending transcription');
  this.call.finishTranscript(text);
  await setImmediate();
});

When('the speaker pauses at {int} ms', async function (this: VoiceWorld, at: number) {
  this.call.draft.quiet(at);
  await setImmediate();
});

When('the speaker resumes', function (this: VoiceWorld) {
  this.call.draft.resume();
  expect(this.call.draft.waiting).toBe(false);
});

When('the call ends', function (this: VoiceWorld) {
  this.call.draft.cancel();
});

async function advance(ms: number) {
  mock.timers.tick(ms);
  await setImmediate();
}

When('silence continues for {int} ms', advance);
When('{int} ms pass before the next pause', advance);

When('the late decision returns {string}', async function (this: VoiceWorld, choice: string) {
  if (!this.call.resolvePending) throw new Error('No pending decision');
  this.call.resolvePending(decision(choice));
  await setImmediate();
});

Then('the pause threshold is {int} ms', function (this: VoiceWorld, ms: number) {
  expect(this.call.draft.pauseMs).toBe(ms);
});

Then(
  'Decisions has checked {string} {int} time(s)',
  function (this: VoiceWorld, text: string, count: number) {
    expect(this.call.checks).toHaveLength(count);
    for (const question of this.call.checks) expect(question).toContain(`Transcript: ${text}`);
  },
);

Then('the second check reports another second of silence', function (this: VoiceWorld) {
  expect(this.call.checks[1]).toContain('Another second');
});

Then('the last check includes {string}', function (this: VoiceWorld, text: string) {
  expect(this.call.checks.at(-1)).toContain(text);
});

Then('Decisions was not contacted', function (this: VoiceWorld) {
  expect(this.call.checks).toEqual([]);
});

Then('the pending decision was cancelled', function (this: VoiceWorld) {
  expect(this.call.pendingSignal?.aborted).toBe(true);
});

Then('the live draft contains {string}', function (this: VoiceWorld, text: string) {
  expect(this.call.draft.text).toBe(text);
});

Then(
  'the only message is {string} from {int} ms',
  function (this: VoiceWorld, text: string, at: number) {
    expect(this.call.messages).toEqual([{ text, at }]);
  },
);

function expectNoDelivery(call: VoiceCall) {
  expect(call.messages).toEqual([]);
  expect(call.notices).toEqual([]);
}

Then('no message or discard notice was emitted', function (this: VoiceWorld) {
  expectNoDelivery(this.call);
});

Then('the draft is waiting without sending or discarding speech', function (this: VoiceWorld) {
  expect(this.call.draft.waiting).toBe(true);
  expectNoDelivery(this.call);
});

Then('the draft was discarded once without sending', function (this: VoiceWorld) {
  expect(this.call.messages).toEqual([]);
  expect(this.call.notices).toHaveLength(1);
  expect(this.call.draft.text).toBe('');
});

Then('the speaker is told nothing was sent', function (this: VoiceWorld) {
  expect(this.call.notices[0]).toContain('Nothing was sent');
});
