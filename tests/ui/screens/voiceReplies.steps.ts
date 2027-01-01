import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { fn, type Mock } from 'jest-mock';

import { snapshot, view } from '../../support/ui/session.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import type { DomWorld } from '../dom.steps.ts';

interface Call extends DomWorld {
  mic: ReturnType<DomWorld['ui']['liveAudio']>;
  sockets: ReturnType<DomWorld['ui']['openConversation']>;
  request: Mock<typeof fetch>;
  resolve: (result: Response) => void;
  sequence: number;
}

Given<Call>('a WebRTC call with a pending Pi reply', async function () {
  this.cleanup.defer(this.ui.setupVoice());
  this.mic = this.ui.liveAudio();
  this.sockets = this.ui.openConversation();
  this.sequence = 1;
  this.request = fn<typeof fetch>().mockImplementation(
    () =>
      new Promise((resolve) => {
        this.resolve = resolve;
      }),
  );
  this.request.mockResolvedValueOnce(Response.json({ sdp: 'answer' }));
  stubGlobal('fetch', this.request);
  expect(this.mic.getUserMedia).not.toHaveBeenCalled();
  await this.ui.click('Start voice call');
  expect(this.ui.screen.getByRole('dialog', { name: 'Live voice' })).toBeTruthy();
  expect(this.mic.getUserMedia).toHaveBeenCalledTimes(1);
  expect(this.mic.stream.getAudioTracks()[0].enabled).toBe(true);
});

function update(call: Call, current: ReturnType<typeof view>) {
  const state = snapshot({ sequence: ++call.sequence, view: current });
  call.ui.act(() => call.sockets[1].emit({ type: 'snapshot', ...state }));
}

function preview(call: Call, content: string, turn_id = '1') {
  const blocks = {
    0: { type: 'thinking' as const, content: 'Private thought. More' },
    1: { type: 'text' as const, content },
  };
  update(call, view({ status: 'working', partial: { turn_id, blocks } }));
}

function messages(call: Call) {
  return call.request.mock.calls
    .filter(([, init]) => init?.method === 'PUT')
    .map(([, init]) => init?.body);
}

function speak(call: Call) {
  call.mic.frames(0.06, 0);
  call.ui.act(() => call.mic.peer.complete('Where?'));
}

When<Call>('the caller speaks for 31 seconds with a brief breath and then pauses', function () {
  this.mic.feed(0.06, 31_000);
  this.mic.feed(0, 350);
  this.mic.frames(0.06, 0);
  expect(this.mic.peer.commands).toEqual([{ type: 'input_audio_buffer.commit' }]);
});

When<Call>('the caller continues while the previous transcription finishes', function () {
  this.mic.frames(0.06);
  this.ui.act(() => this.mic.peer.complete('Show me'));
  expect(this.ui.screen.queryByText('Show me')).toBeNull();
  expect(this.ui.screen.getByText('Transcribing')).toBeTruthy();
  expect(this.ui.api.decide).not.toHaveBeenCalled();
  this.mic.frames(0);
  this.ui.act(() => this.mic.peer.complete('the map.', 'second'));
});

Then<Call>('the call submits one joined turn and no recordings', async function () {
  await this.ui.screen.findByText('Working');
  expect(this.ui.api.startCall).toHaveBeenCalledWith('trip');
  expect(this.request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'PUT']);
  expect(this.request.mock.calls[1][0]).toMatch(/^\/api\/ui\/sessions\/voice\/voice\//);
  expect(messages(this)).toEqual(['{"message":"Show me the map."}']);
});

When<Call>('the caller asks Pi for directions', async function () {
  this.request.mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'running' }));
  speak(this);
  await this.ui.screen.findByText('Thinking');
});

When<Call>('Pi runs a tool during the call', function () {
  update(this, view({ status: 'working', tool_running: true }));
});

Then<Call>('the call status is only {string}', function (status: string) {
  const dialog = this.ui.screen.getByRole('dialog', { name: 'Live voice' });
  const indicator = dialog.querySelector('[role="status"]');
  expect(indicator?.textContent).toBe(status);
  const badge = dialog.querySelector('span[aria-hidden="true"] > svg');
  expect(
    badge?.classList.contains(
      status === 'Thinking' ? 'lucide-message-circle-more' : 'lucide-settings',
    ),
  ).toBe(true);
  expect(dialog.textContent).not.toMatch(/OpenAI|interrupt|tool|Where\?/i);
});

When<Call>('Pi previews {string}', function (text: string) {
  preview(this, text);
});

When<Call>('Pi streams thinking, a different turn, markup and an unfinished sentence', function () {
  preview(this, 'Not this turn. More', 'other');
  preview(this, '[Link. More');
  preview(this, 'Visit Berlin');
});

Then<Call>('no reading has started', function () {
  expect(this.mic.peer.readings).toEqual([]);
});

When<Call>('Pi finishes with {string}', async function (reply: string) {
  await this.ui.act(async () =>
    this.resolve(Response.json({ turn_id: '1', status: 'completed', reply })),
  );
});

Then<Call>('the only reading is {string}', async function (text: string) {
  await this.ui.waitFor(() => expect(this.mic.peer.readings).toEqual([text]));
  this.mic.peer.play();
  await this.ui.screen.findByText('Speaking');
});

When<Call>('the first reading finishes after its audio drains', async function () {
  const peer = this.mic.peer;
  const id = peer.commands.at(-1)?.response?.metadata.reading;
  peer.emit('response.done', { response: { id, status: 'completed' } });
  peer.emit('output_audio_buffer.stopped', { response_id: id });
  expect(this.mic.gate.gain.value).toBe(1);
  this.mic.sound.level = 0;
  await this.ui.screen.findByText('Thinking');
  expect(this.mic.gate.gain.value).toBe(0);
});

Then<Call>('the only additional reading is {string}', async function (text: string) {
  await this.ui.waitFor(() => expect(this.mic.peer.readings.slice(1)).toEqual([text]));
  this.mic.sound.level = 0.5;
  this.mic.peer.play();
  await this.ui.screen.findByText('Speaking');
});

function approval(call: Call) {
  update(call, view({ dialog: { id: 'booking', method: 'confirm', title: 'Confirm booking?' } }));
}

When(
  /^the preview is withdrawn for (revised text|missing turn ID|approval)$/,
  function (this: Call, reason: string) {
    if (reason === 'revised text') return preview(this, 'Tomorrow. At three. Take');
    if (reason === 'missing turn ID')
      return update(this, view({ status: 'working', partial: { blocks: {} } }));
    approval(this);
    update(this, view());
  },
);

Then<Call>('the speaker stops without aborting the receipt wait', function () {
  expect(this.mic.gate.gain.value).toBe(0);
  expect(this.mic.peer.commands).toContainEqual({ type: 'output_audio_buffer.clear' });
  expect(this.request.mock.calls[2][1]?.signal?.aborted).toBe(false);
});

When<Call>('the microphone picks up short noise and then sustained speech', function () {
  const { feed } = this.mic;
  feed(0.06, 210);
  feed(0, 500);
  feed(0.017, 500);
  expect(this.mic.gate.gain.value).toBe(1);
  feed(0.06, 180);
  feed(0, 40);
  feed(0.06, 210);
  expect(this.mic.gate.gain.value).toBe(0);
  expect(this.mic.stopTrack).not.toHaveBeenCalled();
  this.request.mockResolvedValueOnce(Response.json({ turn_id: '2', status: 'queued' }));
  this.mic.frames(0);
  this.ui.act(() => this.mic.peer.complete('Book it.', 'second'));
});

Then<Call>('the audio stops and a second message is submitted', async function () {
  await this.ui.screen.findByText('Thinking');
  expect(messages(this)).toEqual(['{"message":"Where?"}', '{"message":"Book it."}']);
});

When<Call>('the second turn queues and an approval appears', function () {
  update(this, view({ queued_turns: [{ id: '2', message: 'Book it.' }] }));
  expect(this.ui.screen.getByText('Working')).toBeTruthy();
  expect(this.mic.stream.getAudioTracks()[0].enabled).toBe(false);
  this.mic.frames(0.06, 0);
  approval(this);
  this.mic.frames(0.06, 0);
});

Then<Call>('speech cannot answer the approval and mute releases the track', async function () {
  expect(this.ui.screen.getByText('Paused')).toBeTruthy();
  expect(this.mic.peer.commands.filter((c) => c.type === 'input_audio_buffer.commit')).toHaveLength(
    2,
  );
  await this.ui.click('Mute voice');
  expect(this.request.mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(true);
  expect(this.mic.stopTrack).toHaveBeenCalledTimes(1);
  expect(this.ui.screen.getByRole('button', { name: 'Confirm' })).toBeTruthy();
  await this.ui.click('End voice');
  expect(this.ui.api.endCall).toHaveBeenCalledWith('voice');
  expect(document.activeElement).toBe(this.ui.screen.getByRole('textbox'));
});

When<Call>('the caller corrects the request before Pi starts speaking', function () {
  this.mic.feed(0.018, 210);
  this.mic.frames(0);
  this.ui.act(() => this.mic.peer.complete('Friday.', 'second'));
});

Then<Call>('only the receipt wait is aborted and Pi receives the correction', async function () {
  await this.ui.screen.findByText('Working');
  expect(this.request.mock.calls[2][1]?.signal?.aborted).toBe(true);
  expect(this.request.mock.calls.map(([, init]) => init?.method)).toEqual([
    'POST',
    'PUT',
    'GET',
    'PUT',
  ]);
  expect(messages(this)).toEqual(['{"message":"Where?"}', '{"message":"Friday."}']);
});

When<Call>('the audio context is suspended during WebRTC playback', function () {
  this.mic.suspendAudio();
  expect(this.mic.gate.gain.value).toBe(0);
  expect(this.mic.stopTrack).toHaveBeenCalledTimes(1);
  expect(this.mic.peer.close).toHaveBeenCalledTimes(1);
});

Then<Call>('resuming reconnects without replaying the old reply', async function () {
  this.request.mockResolvedValueOnce(Response.json({ sdp: 'new answer' }));
  await this.ui.click('Resume voice');
  expect(this.ui.screen.getByText('Listening')).toBeTruthy();
  expect(this.mic.peer.readings).toHaveLength(1);
  expect(this.mic.peer.setRemoteDescription).toHaveBeenCalledTimes(2);
});

When<Call>('the session disconnects before the voice message is acknowledged', async function () {
  speak(this);
  await this.ui.screen.findByText('Working');
  this.ui.act(() => this.sockets[1].close());
  expect(this.request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect(this.mic.stopTrack).toHaveBeenCalledTimes(1);
});

When<Call>('the call reconnects and finds the original receipt', async function () {
  await this.ui.waitFor(() => expect(this.sockets.length).toBe(3), { timeout: 2500 });
  this.ui.act(() => this.sockets[2].emit({ type: 'snapshot', ...snapshot({ sequence: 2 }) }));
  const receipt = { turn_id: 'saved', status: 'completed', reply: 'Do not replay.' };
  this.request
    .mockResolvedValueOnce(Response.json(receipt))
    .mockResolvedValueOnce(Response.json({ sdp: 'answer' }));
  await this.ui.click('Resume voice');
  expect(this.ui.screen.getByText('Listening')).toBeTruthy();
  await this.ui.act(async () => this.resolve(Response.json(receipt)));
});

Then<Call>('a late acknowledgement does not replay audio or send the message again', function () {
  const calls = this.request.mock.calls;
  expect(calls[2]).toMatchObject([calls[1][0], { method: 'GET' }]);
  expect(calls.map(([, init]) => init?.method)).toEqual(['POST', 'PUT', 'GET', 'POST']);
  expect(this.mic.peer.readings).toEqual([]);
});
