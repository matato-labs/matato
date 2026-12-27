import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { fn, type Mock } from 'jest-mock';

import { stubGlobal } from '../../support/ui/globals.ts';
import type { DomWorld } from '../dom.steps.ts';

interface NativeWorld extends DomWorld {
  mic: ReturnType<DomWorld['ui']['liveAudio']>;
  request: Mock<typeof fetch>;
}

Given<NativeWorld>('this device uses Native Voice', function () {
  window.localStorage.setItem('matato.voiceMode', 'native');
  this.cleanup.defer(() => window.localStorage.removeItem('matato.voiceMode'));
  this.cleanup.defer(this.ui.setupVoice());
  this.mic = this.ui.liveAudio();
  this.ui.openConversation();
  this.request = fn<typeof fetch>().mockResolvedValueOnce(Response.json({ sdp: 'answer' }));
  stubGlobal('fetch', this.request);
});

When<NativeWorld>('I start a native call and mute the microphone', async function () {
  await this.ui.click('Start voice call');
  await this.ui.screen.findByText('Listening');
  expect(this.request.mock.calls[0][0]).toBe('/api/ui/sessions/voice/native-voice');
  await this.ui.click('Mute voice');
  expect(this.mic.stream.getAudioTracks()[0].enabled).toBe(false);
});

Then<NativeWorld>('resuming keeps the original native peer', async function () {
  await this.ui.click('Resume voice');
  expect(this.mic.stream.getAudioTracks()[0].enabled).toBe(true);
  expect(this.mic.peer.close).not.toHaveBeenCalled();
  expect(this.mic.getUserMedia).toHaveBeenCalledTimes(1);
});

Then<NativeWorld>('spoken output needs no API readback', async function () {
  this.ui.act(() => this.mic.peer.emit('output_transcript.added'));
  await this.ui.screen.findByText('Speaking');
  await this.ui.click('Stop reply audio');
  await this.ui.screen.findByText('Listening');
  expect(this.request).toHaveBeenCalledTimes(1);
  expect(this.mic.peer.commands).toEqual([]);
});

Then<NativeWorld>('hanging up releases the native microphone', async function () {
  await this.ui.click('End voice');
  expect(this.mic.stopTrack).toHaveBeenCalledTimes(1);
  expect(this.mic.peer.close).toHaveBeenCalledTimes(1);
});
