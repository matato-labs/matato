import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { fn, type Mock } from 'jest-mock';

import type { Peer } from '../../support/ui/voice.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import type { DomWorld } from '../dom.steps.ts';

interface Call extends DomWorld {
  peer: Peer;
  mic: ReturnType<DomWorld['ui']['liveAudio']>;
  request: Mock<typeof fetch>;
}

Given<Call>('a live WebRTC call on this device', async function () {
  this.cleanup.defer(this.ui.setupVoice());
  this.mic = this.ui.liveAudio();
  const peer = this.mic.peer;
  this.peer = peer;
  this.ui.openConversation();
  this.request = fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ sdp: 'answer' }))
    .mockResolvedValueOnce(
      Response.json({ turn_id: 'turn', status: 'completed', reply: 'Take the train.' }),
    );
  stubGlobal('fetch', this.request);
  await this.ui.click('Start voice call');
  await this.ui.screen.findByText('Listening');
  this.mic.feed(0, 100);
  expect(peer.setRemoteDescription).toHaveBeenCalledWith({ type: 'answer', sdp: 'answer' });
  expect(peer.addTrack).toHaveBeenCalledWith(this.mic.stream.getAudioTracks()[0]);
});

When<Call>('the caller starts speaking over WebRTC', async function () {
  this.mic.frames(0.06);
  this.ui.act(() =>
    this.peer.emit('conversation.item.input_audio_transcription.delta', { delta: 'Go to Paris' }),
  );
  await this.ui.screen.findByText('Transcribing');
  expect(this.ui.screen.queryByText('Go to Paris')).toBeNull();
  expect(this.ui.api.decide).not.toHaveBeenCalled();
  this.mic.feed(0, 420);
  expect(this.peer.commands).toEqual([{ type: 'input_audio_buffer.commit' }]);
  this.ui.act(() => this.peer.emit('input_audio_buffer.committed'));
});

When<Call>('the caller mutes before transcription finishes', async function () {
  await this.ui.click('Mute voice');
  this.ui.act(() =>
    this.peer.emit('conversation.item.input_audio_transcription.completed', {
      transcript: 'Go to Paris.',
    }),
  );
});

Then<Call>('the live peer closes and late text cannot reach Pi', function () {
  expect(this.peer.close).toHaveBeenCalledTimes(1);
  expect(this.peer.channel.close).toHaveBeenCalledTimes(1);
  expect(this.mic.stopTrack).toHaveBeenCalledTimes(1);
  expect(this.request).toHaveBeenCalledTimes(1);
  expect(this.ui.api.decide).not.toHaveBeenCalled();
});

When<Call>('the WebRTC transcript finishes with a correction', function () {
  this.ui.act(() =>
    this.peer.emit('conversation.item.input_audio_transcription.completed', {
      transcript: 'Go to Berlin.',
    }),
  );
});

Then<Call>(
  "Pi gets only the correction and the voice model reads Pi's reply out of context",
  async function () {
    await this.ui.waitFor(() => expect(this.peer.commands.at(-1)?.type).toBe('response.create'), {
      timeout: 2000,
    });
    expect(this.request).toHaveBeenCalledTimes(2);
    expect(this.request.mock.calls[1][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ message: 'Go to Berlin.' }),
    });
    const { response } = this.peer.commands.at(-1)!;
    expect(response).toMatchObject({
      conversation: 'none',
      input: [{ content: [{ type: 'input_text', text: 'Take the train.' }] }],
    });
    this.ui.act(() =>
      this.peer.emit('response.created', { response: { ...response, id: 'reading' } }),
    );
    await this.ui.screen.findByText('Speaking');
    expect(this.mic.gate.gain.value).toBe(1);
  },
);

When<Call>('the caller stops WebRTC playback', async function () {
  await this.ui.click('Stop reply audio');
});

Then<Call>('the speaker is silent without closing the live microphone', function () {
  expect(this.mic.gate.gain.value).toBe(0);
  expect(this.mic.stopTrack).not.toHaveBeenCalled();
  expect(this.peer.commands.slice(-2)).toEqual([
    { type: 'response.cancel', response_id: 'reading' },
    { type: 'output_audio_buffer.clear' },
  ]);
});

When<Call>('the WebRTC connection fails', function () {
  this.ui.act(() => this.peer.channel.onerror());
});

Then<Call>('the microphone stops without a recording upload', function () {
  expect(this.mic.stopTrack).toHaveBeenCalledTimes(1);
  expect(this.request.mock.calls.map(([url]) => url)).toEqual(['/api/ui/speech/live-webrtc']);
});

Then<Call>('the call error appears once in the chat pop-up', async function () {
  const popup = await this.ui.screen.findByRole('alert');
  expect(popup.textContent).toMatch(/WebRTC disconnected/);
  expect(popup.closest('dialog')).toBe(this.ui.screen.getByRole('dialog', { name: 'Live voice' }));
  expect(this.ui.screen.getAllByText(/WebRTC disconnected/)).toHaveLength(1);
  expect(this.ui.screen.getByText('Paused')).toBeTruthy();
  expect(popup.closest('[role="status"]')).toBeNull();
});
