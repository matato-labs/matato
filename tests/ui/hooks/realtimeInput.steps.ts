import { mock } from 'node:test';

import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { RealtimeInput } from '../../../src/ui/hooks/realtimeInput.ts';
import { VoiceDraft } from '../../../src/ui/hooks/voiceDraft.ts';

interface Call {
  input: RealtimeInput;
  draft: VoiceDraft;
  sent: Array<string>;
  commands: Array<string>;
  errors: Array<string>;
  display: string;
}

Given<Call>('a WebRTC call with manual turn detection', function () {
  mock.timers.enable({ apis: ['setTimeout'] });
  this.sent = [];
  this.commands = [];
  this.errors = [];
  this.draft = new VoiceDraft(
    {
      update() {},
      ignored() {},
      fail: (error) => this.errors.push(error.message),
      send: (text) => this.sent.push(text),
    },
    false,
  );
  this.input = new RealtimeInput(
    {
      append: (text) => this.draft.append(text),
      quiet: (at) => this.draft.quiet(at),
      pauseMs: () => this.draft.pauseMs,
      update: () => {
        this.display = this.input.partial;
      },
      failed: (message) => this.errors.push(message),
    },
    (type) => this.commands.push(type),
  );
});

After<Call>('@realtimeInput', function () {
  this.input.reset();
  this.draft.cancel();
  mock.timers.reset();
});

When<Call>('speech starts on the live track', function () {
  this.input.start();
  this.draft.resume();
});

When<Call>('the partial transcript of {string} is {string}', function (id: string, text: string) {
  this.input.event('conversation.item.input_audio_transcription.delta', id, text);
});

Then<Call>('the caller sees {string} without a submission', function (text: string) {
  expect(this.display).toBe(text);
  expect(this.sent).toEqual([]);
});

When<Call>('the speaker stops for item {string}', function (id: string) {
  this.input.commit(performance.now());
  expect(this.commands.shift()).toBe('input_audio_buffer.commit');
  this.input.event('input_audio_buffer.committed', id);
});

When<Call>('the final transcript of {string} is {string}', function (id: string, text: string) {
  this.input.event('conversation.item.input_audio_transcription.completed', id, text);
  mock.timers.tick(2000);
});

When<Call>('the speaker stops before acknowledgement', function () {
  this.input.commit(performance.now());
  expect(this.commands.shift()).toBe('input_audio_buffer.commit');
});

When<Call>('the provider acknowledges item {string}', function (id: string) {
  this.input.event('input_audio_buffer.committed', id);
});

Then<Call>('the live preview is empty', function () {
  expect(this.input.partial).toBe('');
});

When<Call>('speech may be starting again', function () {
  this.input.setOnset(true);
});

When<Call>(
  'a brief noise starts after the final transcript of {string} is {string}',
  function (id: string, text: string) {
    this.input.event('conversation.item.input_audio_transcription.completed', id, text);
    this.input.setOnset(true);
    mock.timers.tick(2000);
  },
);

When<Call>('the sound fades without speech', function () {
  this.input.setOnset(false);
  mock.timers.tick(2000);
});

When<Call>('the live track pauses for approval', function () {
  this.input.reset();
});

Then<Call>('no live message is submitted', function () {
  expect(this.sent).toEqual([]);
});

Then<Call>('Pi receives only {string}', function (text: string) {
  expect(this.sent).toEqual([text]);
  expect(this.input.partial).toBe('');
  expect(this.errors).toEqual([]);
});

When<Call>('the provider never sends the final text', function () {
  mock.timers.tick(15_000);
});

Then<Call>(
  'the call reports a transcription failure without sending the partial text',
  function () {
    expect(this.sent).toEqual([]);
    expect(this.errors).toEqual([expect.stringContaining('transcription stopped')]);
  },
);
