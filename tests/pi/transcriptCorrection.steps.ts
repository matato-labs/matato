import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { createSpeechService } from '../../src/domain/speech/index.ts';
import { transcriptCorrection } from '../../src/pi/transcriptCorrection.ts';
import { voiceLimit } from '../../src/shared/speech.ts';

type CorrectionWorld = {
  original: string;
  result?: string;
  requests: Array<string>;
};

function answer(transcript: string) {
  return { type: 'text', text: JSON.stringify({ transcript }) };
}

function reply(block = answer('Deploy version 3.')) {
  return {
    type: 'message_end',
    message: {
      role: 'assistant',
      model: 'gpt-6.1-terra',
      stopReason: 'stop',
      content: [block],
    },
  };
}

const invalidContent = new Map([
  ['a blank transcript', answer('   ')],
  ['an oversized transcript', answer('x'.repeat(voiceLimit + 1))],
  ['malformed JSON', { type: 'text', text: '{' }],
  ['a missing transcript', { type: 'text', text: '{}' }],
  ['a non-text transcript', { type: 'text', text: '{"transcript":42}' }],
]);

function unusableReply(kind: string) {
  const block = invalidContent.get(kind);
  if (block) return reply(block);

  const event = reply();
  if (kind === 'a truncated answer') event.message.stopReason = 'length';
  else if (kind === 'an answer from another model') event.message.model = 'other';
  else if (kind === 'two conflicting answers')
    event.message.content.push(answer('Cancel deployment.'));
  else throw new Error(`Unexpected reply: ${kind}`);
  return event;
}

Given('the recognized speech is {string}', function (this: CorrectionWorld, speech: string) {
  this.original = speech;
  this.requests = [];
});

When('Terra starts a correction with {string}', function (this: CorrectionWorld, text: string) {
  const event = reply(answer(text));
  event.type = 'message_update';
  this.result = transcriptCorrection(JSON.stringify(event), this.original);
});

Then('the correction is still pending', function (this: CorrectionWorld) {
  expect(this.result).toBeUndefined();
});

When(
  'Terra completes the correction with {string}',
  function (this: CorrectionWorld, text: string) {
    this.result = transcriptCorrection(JSON.stringify(reply(answer(text))), this.original);
  },
);

When(/^the correction provider returns (.+)$/, function (this: CorrectionWorld, kind: string) {
  this.result = transcriptCorrection(JSON.stringify(unusableReply(kind)), this.original);
});

Then('the original speech is retained', function (this: CorrectionWorld) {
  expect(this.result).toBe(this.original);
});

When(
  /^the recording is transcribed for (live voice|dictation)$/,
  async function (this: CorrectionWorld, mode: string) {
    const speech = createSpeechService({
      fetchSecret: () => 'test-key',
      provider: {
        keyName: 'TEST_KEY',
        transcribe: async () => this.original,
        speak: async () => {
          throw new Error('Unexpected playback');
        },
      },
      correctTranscript: async (text) => {
        this.requests.push(text);
        return 'The tests are';
      },
    });
    try {
      const audio = new File(['speech'], 'speech.wav');
      this.result = await speech.transcribe(
        audio,
        new AbortController().signal,
        mode === 'live voice',
      );
    } finally {
      speech.close();
    }
  },
);

Then('the correction request count is {int}', function (this: CorrectionWorld, count: number) {
  expect(this.requests).toEqual(Array(count).fill(this.original));
});

function expectTranscript(this: CorrectionWorld, text: string) {
  expect(this.result).toBe(text);
}

Then('the corrected transcript is {string}', expectTranscript);
Then('the returned speech is {string}', expectTranscript);
