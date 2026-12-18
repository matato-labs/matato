import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { fn, mocked, type Mock } from 'jest-mock';

import { snapshot, view } from '../../support/ui/fixtures.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import { seedSession } from '../../support/ui/socket.ts';
import type { DomWorld } from '../dom.steps.ts';

Given<DomWorld>('a written train reply followed by two call summaries', function () {
  const messages = [
    { role: 'user', content: 'When is my train?' },
    { role: 'assistant', content: 'It leaves at eleven.' },
    { role: 'custom', content: '**Voice call summary**\n\nLunch at one.' },
    { role: 'custom', content: '**Voice call summary**\n\nMeet at the station.' },
  ];
  seedSession({ type: 'snapshot', ...snapshot({ view: view({ messages }) }) });
});

When<DomWorld>('I open the written train conversation', function () {
  this.ui.conversation();
});

Then<DomWorld>('the reply and both summaries appear as separate messages', async function () {
  const { screen } = this.ui;
  await screen.findByText('Meet at the station.');
  expect(screen.getAllByText('Voice call summary')).toHaveLength(2);
  expect(screen.getByText('Lunch at one.')).toBeTruthy();
  expect(screen.getByText('It leaves at eleven.')).toBeTruthy();
});

interface VoiceWorld extends DomWorld {
  mic: ReturnType<DomWorld['ui']['liveAudio']>;
  request: Mock<typeof fetch>;
  status: number;
  transcript: string;
}

Given<VoiceWorld>('a live voice call transcribes {string}', async function (text: string) {
  this.cleanup.defer(this.ui.setupVoice());
  this.mic = this.ui.liveAudio();
  this.ui.openConversation();
  this.request = fn<typeof fetch>().mockReturnValue(new Promise<Response>(() => {}));
  this.transcript = text;
  this.request.mockResolvedValueOnce(Response.json({ sdp: 'answer' }));
  stubGlobal('fetch', this.request);
  await this.ui.click('Start voice call');
});

When<VoiceWorld>('I speak and pause for {int} milliseconds', function (ms: number) {
  mocked(this.ui.api.decide).mockResolvedValueOnce({ choice: 'wait' });
  this.mic.frames(0.06);
  this.mic.feed(0, ms);
  this.ui.act(() => this.mic.peer.complete(this.transcript));
});

Then<VoiceWorld>('the call shows Transcribing without asking Decisions', async function () {
  await this.ui.screen.findByText('Transcribing');
  expect(this.ui.screen.queryByText('Find Berlin')).toBeNull();
  expect(this.ui.api.decide).not.toHaveBeenCalled();
});

Then<VoiceWorld>(
  'Decisions waits once and sends the unchanged draft on the second check',
  async function () {
    const { api, screen, waitFor } = this.ui;
    await waitFor(() => expect(api.decide).toHaveBeenCalledTimes(1), { timeout: 2000 });
    await screen.findByText('Working', {}, { timeout: 2000 });
    expect(api.decide).toHaveBeenCalledTimes(2);
    expect(this.request.mock.calls[1][1]?.body).toBe('{"message":"Find Berlin"}');
  },
);

When<VoiceWorld>('I hide and reopen the tab during the send', async function () {
  const { act, waitFor, mocks } = this.ui;
  this.mic.frames(0.06, 0);
  act(() => this.mic.peer.complete(this.transcript));
  await waitFor(() => expect(this.request.mock.calls.at(-1)?.[1]?.method).toBe('PUT'));
  const hidden = mocks.spyOn(document, 'hidden', 'get');
  for (const value of [true, false]) {
    hidden.mockReturnValue(value);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
  }
});

Then<VoiceWorld>('the microphone stops and the send is interrupted', function () {
  expect(this.request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect(this.mic.stopTrack).toHaveBeenCalledTimes(1);
  expect(this.request).toHaveBeenCalledTimes(2);
});

When<VoiceWorld>('restarting voice returns receipt status {int}', async function (status: number) {
  this.status = status;
  const body = { turn_id: 'saved', status: 'completed', reply: 'Do not replay.' };
  this.request
    .mockResolvedValueOnce(Response.json(body, { status }))
    .mockResolvedValueOnce(Response.json({ sdp: 'answer' }));
  await this.ui.click('Start voice call');
});

Then<VoiceWorld>('the call resumes without repeating the message', async function () {
  const { screen, click } = this.ui;
  const { request, status } = this;
  const path = request.mock.calls[1][0];
  expect(request.mock.calls[2]).toMatchObject([path, { method: 'GET' }]);
  if (status !== 200) {
    expect(screen.getByText(/delivery unconfirmed/i)).toBeTruthy();
    await click('Resume voice');
  }
  expect(screen.getByText('Listening')).toBeTruthy();
  expect(request.mock.calls.map(([, init]) => init?.method)).toEqual([
    'POST',
    'PUT',
    'GET',
    'POST',
  ]);
});
