// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { api } from '../../../src/ui/api.ts';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { openConversation, setupVoice, voiceSockets } from '../../support/ui/liveCall.tsx';
import { pendingResponse } from '../../support/ui/conversation.tsx';
import { desktop } from '../../support/ui/desktop.ts';
import { snapshot, view } from '../../support/ui/fixtures.ts';
import { seedSession } from '../../support/ui/socket.ts';
import { liveAudio, microphone, shortAudio } from '../../support/ui/voice.ts';

beforeEach(setupVoice);

it('transcribes raw audio into the latest editable draft without sending a turn', async () => {
  const mic = microphone();
  const response = pendingResponse();
  openConversation();
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  fireEvent.change(input, { target: { value: 'Plan' } });
  const toolbar = input.parentElement!;
  expect(toolbar.nextElementSibling).toBeNull();
  const dictate = within(toolbar).getByRole('button', {
    name: 'Dictate',
    description: /sends audio to your speech provider/i,
  });
  await userEvent.click(dictate);
  expect(within(toolbar).getByRole('button', { name: 'Cancel dictation' })).toBeTruthy();
  await userEvent.click(
    within(toolbar).getByRole('button', { name: 'Stop recording', description: /2 minutes/ }),
  );
  expect(screen.getByRole('button', { name: 'Transcribing' })).toBeTruthy();
  expect(mic.stopTrack).toHaveBeenCalledOnce();
  const [path, upload] = response.request.mock.calls[0]!;
  expect(path).toBe('/api/ui/speech/transcriptions');
  expect(upload).toMatchObject({
    method: 'POST',
    headers: { 'Content-Type': 'audio/webm;codecs=opus' },
  });
  expect(upload?.body).toBeInstanceOf(Blob);
  expect(upload?.body).toHaveProperty('size', 11);

  fireEvent.change(input, { target: { value: 'Plan a trip to' } });
  await act(async () => response.resolve(Response.json({ text: 'Berlin.' })));
  expect(input.value).toBe('Plan a trip to Berlin.');
  expect(response.request).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole('log')).queryByText('Plan a trip to Berlin.')).toBeNull();
});

it('preserves the draft when the microphone is denied or the gateway needs setup', async () => {
  const mic = microphone();
  mic.getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  const response = pendingResponse();
  openConversation();
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  fireEvent.change(input, { target: { value: 'Existing plan' } });
  await userEvent.click(screen.getByRole('button', { name: 'Dictate' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/allow microphone access/i);
  expect(response.request).not.toHaveBeenCalled();
  expect(input.value).toBe('Existing plan');

  await userEvent.click(screen.getByRole('button', { name: 'Dictate' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Stop recording' }));
  await act(async () =>
    response.resolve(
      Response.json({ error: 'Set OPENAI_API_KEY in Settings → Voice.' }, { status: 503 }),
    ),
  );
  expect(screen.getByRole('alert').textContent).toMatch(/OPENAI_API_KEY/);
  expect(screen.getByRole('link', { name: 'Open speech settings' }).getAttribute('href')).toBe(
    '/settings/voice',
  );
  expect(input.value).toBe('Existing plan');
});

it('cancels the upload when the conversation changes and ignores its late transcript', async () => {
  microphone();
  const response = pendingResponse();
  seedSession();
  const conversation = (id: string) => <Conversation id={id} onMetadata={() => {}} />;
  const ui = render(conversation('trip'), { wrapper: MemoryRouter });
  fireEvent.change(await screen.findByRole('textbox', { name: 'Message' }), {
    target: { value: 'My notes' },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Dictate' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Stop recording' }));

  ui.rerender(conversation('other'));
  expect(response.request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await act(async () => response.resolve(Response.json({ text: 'Late transcript' })));
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value).toBe('');
  expect(localStorage.getItem('pi-draft:trip')).toBe('My notes');
});

it('releases a microphone granted after cancellation without uploading audio', async () => {
  const mic = microphone();
  let grant!: () => void;
  mic.getUserMedia.mockReturnValueOnce(
    new Promise((resolve) => {
      grant = () => resolve(mic.stream);
    }),
  );
  const response = pendingResponse();
  openConversation();
  await userEvent.click(screen.getByRole('button', { name: 'Dictate' }));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }));
  await act(async () => grant());
  expect(mic.stopTrack).toHaveBeenCalledOnce();
  const voice = liveAudio();
  voice.getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  await startVoice();
  expect(screen.getByText(/Microphone access was denied/)).toBeTruthy();
  fireEvent.click(button('Resume voice'));
  act(() => window.dispatchEvent(new Event('pagehide')));
  await vi.waitFor(() => expect(voice.stopTrack).toHaveBeenCalledOnce());
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy();
  expect(response.request).not.toHaveBeenCalled();
});

it('stops at two minutes and refuses to upload a recording over 10 MiB', async () => {
  const mic = microphone();
  const response = pendingResponse();
  openConversation();
  vi.useFakeTimers();
  const dictate = () =>
    act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    });

  await dictate();
  await act(async () => vi.advanceTimersByTimeAsync(119_999));
  expect(screen.getByRole('button', { name: 'Stop recording' })).toBeTruthy();
  expect(response.request).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(screen.getByRole('button', { name: 'Transcribing' })).toBeTruthy();
  expect(mic.stopTrack).toHaveBeenCalledOnce();
  await act(async () => response.resolve(Response.json({ text: '' })));
  expect(screen.getByRole('alert').textContent).toMatch(/no speech/i);

  await dictate();
  await act(async () => mic.chunk(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)])));
  expect(screen.getByRole('alert').textContent).toMatch(/10 MiB/);
  expect(response.request).toHaveBeenCalledOnce();
  expect(mic.stopTrack).toHaveBeenCalledTimes(2);
});

const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => act(async () => fireEvent.click(button(name)));

async function startVoice() {
  await click('Start voice call');
}

it('shows live speech on desktop and joins a brief pause into one message', async () => {
  desktop();
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Show me' }))
    .mockResolvedValueOnce(Response.json({ text: 'the map.' }));

  expect(mic.getUserMedia).not.toHaveBeenCalled();
  await startVoice();
  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  expect(screen.getByRole('dialog', { name: 'Live voice' })).toBeTruthy();
  expect(screen.getByText('Listening')).toBeTruthy();
  mic.frames(0.06);
  vi.mocked(api.decide).mockResolvedValueOnce({ choice: 'wait' });
  mic.feed(0, 1500);
  expect(await screen.findByText('Show me')).toBeTruthy();
  mic.feed(0.06, 40);
  mic.feed(0, 200);
  expect(request).toHaveBeenCalledOnce();
  mic.frames(0.06, 0);
  await screen.findByText('Sending message…');
  expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'POST', 'PUT']);
  expect(api.startCall).toHaveBeenCalledWith('trip');
  expect(request.mock.calls[2][0]).toMatch(/^\/api\/ui\/sessions\/voice\/voice\//);
  expect(request.mock.calls[2][1]?.body).toBe('{"message":"Show me the map."}');
});

it.each([
  ['Which train?', 750, 950],
  ['Read it.', 1000, 1200],
  ['Find Berlin', 1450, 1650],
  ['I was thinking about.', 1850, 2050],
  ['Wait…', 1850, 2050],
] as const)('adapts the end of a turn to “%s” without Decisions', async (text, before, after) => {
  vi.mocked(api.startCall).mockResolvedValueOnce({ id: 'voice', decisions: false });
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  request.mockResolvedValueOnce(Response.json({ text }));
  await startVoice();
  mic.frames(0.06);
  mic.feed(0, before);
  await screen.findByText(text);
  expect(request).toHaveBeenCalledOnce();
  mic.feed(0, after - before);
  await screen.findByText('Sending message…');
  expect(request.mock.calls[1][1]?.body).toBe(JSON.stringify({ message: text }));
});

it('holds a completed question if the speaker continues just before the cutoff', async () => {
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Which day?' }))
    .mockResolvedValueOnce(Response.json({ text: 'And the time?' }));
  await startVoice();
  mic.frames(0.06);
  mic.feed(0, 805);
  await screen.findByText('Which day?');
  mic.frames(0.06);
  mic.feed(0, 550);
  await screen.findByText('Which day? And the time?');
  mic.feed(0, 400);
  await screen.findByText('Sending message…');
  expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'POST', 'PUT']);
  expect(request.mock.calls[2][1]?.body).toBe('{"message":"Which day? And the time?"}');
});

it('keeps listening past 30 seconds and while transcription is pending', async () => {
  const mic = liveAudio();
  openConversation();
  const { request, resolve } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'First' }))
    .mockResolvedValueOnce(Response.json({ text: 'second' }));
  await startVoice();
  mic.feed(0.06, 31_000);
  await screen.findByText('First second');
  expect(request).toHaveBeenCalledTimes(2);
  mic.frames(0);
  await screen.findByText('Finishing transcription…');
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  mic.frames(0.06);
  await act(async () => resolve(Response.json({ text: 'third' })));
  expect(screen.getByText('First second third')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(3);
  request
    .mockResolvedValueOnce(Response.json({ text: 'last.' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'completed' }));
  mic.frames(0);
  await screen.findByText('Listening');
  const puts = request.mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(puts).toHaveLength(1);
  expect(puts[0][1]?.body).toBe('{"message":"First second third last."}');
});

it('discards unsent speech and aborts transcription when muted', async () => {
  const mic = liveAudio();
  openConversation();
  const { request, resolve } = pendingResponse();
  await startVoice();
  mic.frames(0.06);
  mic.feed(0, 700);
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  await click('Mute voice');
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await act(async () => resolve(Response.json({ text: 'Do not send.' })));
  await click('Resume voice');
  mic.frames(0);
  expect(request).toHaveBeenCalledOnce();
  expect(screen.queryByText('Do not send.')).toBeNull();
});

it('keeps breaths inside a phrase and ignores brief noise while waiting for the next phrase', async () => {
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  request.mockResolvedValueOnce(Response.json({ text: 'All one phrase.' }));

  await startVoice();
  mic.feed(0.06, 5000);
  mic.feed(0, 350);
  mic.frames(0.06);
  mic.feed(0, 750);
  await screen.findByText('All one phrase.');
  mic.feed(0.06, 40);
  mic.feed(0, 1300);
  await screen.findByText('Sending message…');
  expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'PUT']);
});

it('synthesizes a quick reply as one clip instead of splitting off its greeting', async () => {
  const mic = liveAudio();
  const sockets = openConversation();
  const { request, resolve } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Where?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'running' }));
  await startVoice();
  mic.frames(0.06, 0);
  await screen.findByText(/Processing · Speak/);
  request.mockResolvedValueOnce(shortAudio());
  const blocks = { 0: { type: 'text' as const, content: 'Of course. Take' } };
  const working = view({ status: 'working', partial: { turn_id: '1', blocks } });
  vi.useFakeTimers();
  act(() => sockets[1].emit({ type: 'snapshot', ...snapshot({ sequence: 2, view: working }) }));
  await act(async () => vi.advanceTimersByTimeAsync(200));
  expect(request).toHaveBeenCalledTimes(3);
  const reply = 'Of course. Take the train to Berlin.';
  await act(async () => resolve(Response.json({ turn_id: '1', status: 'completed', reply })));
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[3][1]?.body).toBe(JSON.stringify({ text: reply }));
  expect(mic.start).toHaveBeenCalledOnce();
});

it('keeps the first word continuous when the stream stalls after the first 100 ms', async () => {
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  let output!: ReadableByteStreamController;
  const stream = new ReadableStream({
    type: 'bytes',
    start(controller) {
      output = controller;
    },
  });
  const headers = { 'content-type': 'application/octet-stream' };
  request
    .mockResolvedValueOnce(Response.json({ text: 'Where?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'completed', reply: 'Berlin.' }))
    .mockResolvedValueOnce(new Response(stream, { headers }));

  await startVoice();
  mic.frames(0.06, 0);
  await vi.waitFor(() => expect(output.byobRequest).toBeTruthy());
  const push = (ms: number) => act(async () => output.enqueue(new Uint8Array(ms * 48).fill(20)));
  await push(100);
  expect(mic.start).not.toHaveBeenCalled();

  mic.clock.now += 0.225;
  await push(300);
  expect(screen.getByText('Speaking')).toBeTruthy();
  expect(mic.start).toHaveBeenCalledOnce();
  const first = mic.start.mock.calls[0][0];

  // Even if only 10 ms of the opening remains, the next block still fits on its clock.
  mic.clock.now = first + 0.39;
  await push(100);
  expect(mic.start.mock.calls[1][0]).toBeCloseTo(first + 0.4, 6);
  await click('Stop reply audio');
  expect(mic.stop).toHaveBeenCalledTimes(2);
});

it('prepares only one segment ahead and cancels both streams on stop', async () => {
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  const sentence = 'Take the train to Berlin. ';
  const reply = sentence.repeat(50).trim();
  const headers = { 'content-type': 'application/octet-stream' };
  request
    .mockResolvedValueOnce(Response.json({ text: 'Where?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'completed', reply }))
    .mockResolvedValueOnce(new Response(new Uint8Array(48_000).fill(20), { headers }));

  await startVoice();
  mic.frames(0.06, 0);
  await screen.findByText('Speaking');
  await vi.waitFor(() => expect(mic.start).toHaveBeenCalledTimes(4));
  const streams = request.mock.calls.slice(2);
  expect(streams).toHaveLength(2);
  expect(streams[0][1]?.body).toBe(JSON.stringify({ text: sentence.repeat(18).trim() }));
  await click('Stop reply audio');
  expect(streams.every(([, init]) => init?.signal?.aborted)).toBe(true);
  expect(mic.stop).toHaveBeenCalledTimes(4);
});

it('streams complete sentences of the matching turn and speaks only the remaining final text', async () => {
  const mic = liveAudio();
  const sockets = openConversation();
  const { request, resolve } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Where?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'running' }));
  await startVoice();
  mic.frames(0.06, 0);
  await screen.findByText(/Processing · Speak/);
  request.mockResolvedValueOnce(shortAudio()).mockResolvedValueOnce(shortAudio());

  let sequence = 1;
  function partial(turn_id: string, content: string) {
    const blocks = {
      0: { type: 'thinking' as const, content: 'Private thought. More' },
      1: { type: 'text' as const, content },
    };
    const change = { fields: { status: 'working' as const }, partial: { turn_id, blocks } };
    act(() => sockets[1].emit({ type: 'change', sequence: ++sequence, change }));
  }
  partial('other', 'Not this turn. More');
  partial('1', '[Link. More');
  partial('1', 'Visit Berlin');
  expect(request).toHaveBeenCalledTimes(3);
  partial('1', 'Visit Berlin. Take');
  await screen.findByText('Speaking');
  expect(mic.start).toHaveBeenCalledOnce();
  mic.endClip();
  expect(screen.getByText(/Processing · Speak/)).toBeTruthy();
  partial('1', 'Visit Berlin. Take the train.');
  expect(request).toHaveBeenCalledTimes(4);
  partial('1', 'Visit Berlin. Take the train. Then');
  await vi.waitFor(() => expect(mic.start).toHaveBeenCalledTimes(2));
  request.mockResolvedValueOnce(shortAudio());
  expect(screen.getByText('Speaking')).toBeTruthy();
  partial('1', 'Visit Berlin. Take the train. Then [walk](https://private.example). More');
  await act(async () => {});
  expect(request).toHaveBeenCalledTimes(5);
  const reply = 'Visit Berlin. Take the train. Then [walk](https://private.example).';
  await act(async () => resolve(Response.json({ turn_id: '1', status: 'completed', reply })));
  await vi.waitFor(() => expect(mic.start).toHaveBeenCalledTimes(3));
  expect(request.mock.calls.slice(3).map(([, init]) => init?.body)).toEqual([
    '{"text":"Visit Berlin."}',
    '{"text":"Take the train."}',
    '{"text":"Then walk."}',
  ]);
});

it('hears a short correction while Pi is thinking without canceling the bot turn', async () => {
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Which day?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'running' }));
  await startVoice();
  mic.frames(0.06, 0);
  await screen.findByText(/Processing · Speak/);
  const receipt = request.mock.calls[2][1]?.signal;

  request.mockResolvedValueOnce(Response.json({ text: 'Friday.' }));
  mic.feed(0.018, 210);
  mic.frames(0);
  await screen.findByText('Sending message…');
  expect(receipt?.aborted).toBe(true);
  expect(request.mock.calls.map(([, init]) => init?.method)).toEqual([
    'POST',
    'PUT',
    'GET',
    'POST',
    'PUT',
  ]);
  expect(request.mock.calls[4][1]?.body).toBe('{"message":"Friday."}');
});

it('withdraws revised provisional speech and waits for the final correction', async () => {
  const mic = liveAudio();
  const sockets = openConversation();
  const { request, resolve } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'When?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'running' }));
  await startVoice();
  mic.frames(0.06, 0);
  await screen.findByText(/Processing · Speak/);
  request.mockResolvedValueOnce(shortAudio()).mockResolvedValueOnce(shortAudio());

  function partial(sequence: number, content: string) {
    const blocks = { 0: { type: 'text' as const, content } };
    const working = view({ status: 'working', partial: { turn_id: '1', blocks } });
    act(() => sockets[1].emit({ type: 'snapshot', ...snapshot({ sequence, view: working }) }));
  }
  partial(2, 'Tomorrow. At noon. Take');
  await screen.findByText('Speaking');
  partial(3, 'Tomorrow. At three. Take');
  expect(mic.stop).toHaveBeenCalledOnce();
  expect(request.mock.calls[3][1]?.signal?.aborted).toBe(true);
  expect(request.mock.calls[2][1]?.signal?.aborted).toBe(false);
  const reply = 'Tomorrow. At three.';
  await act(async () => resolve(Response.json({ turn_id: '1', status: 'completed', reply })));
  await screen.findByText('Speaking');
  expect(request.mock.calls[4][1]?.body).toBe(JSON.stringify({ text: reply }));
});

it.each([100, 500])(
  'withdraws a tool preamble that loses its turn ID after %i ms',
  async (delay) => {
    const mic = liveAudio();
    const sockets = openConversation();
    const { request } = pendingResponse();
    request
      .mockResolvedValueOnce(Response.json({ text: 'Book it.' }))
      .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'running' }));
    await startVoice();
    mic.frames(0.06, 0);
    await screen.findByText(/Processing · Speak/);

    vi.useFakeTimers();
    const blocks = { 0: { type: 'text' as const, content: 'I can help. First' } };
    const working = view({ status: 'working', partial: { turn_id: '1', blocks } });
    act(() => sockets[1].emit({ type: 'snapshot', ...snapshot({ sequence: 2, view: working }) }));
    await act(async () => vi.advanceTimersByTimeAsync(delay));
    const change = { partial: { blocks: {} } };
    act(() => sockets[1].emit({ type: 'change', sequence: 3, change }));
    await act(async () => vi.advanceTimersByTimeAsync(500));

    if (delay === 100) expect(request).toHaveBeenCalledTimes(3);
    else expect(request.mock.calls[3][1]?.signal?.aborted).toBe(true);
    expect(request.mock.calls[2][1]?.signal?.aborted).toBe(false);
  },
);

it('stops provisional speech for an approval without losing the final reply', async () => {
  const mic = liveAudio();
  const sockets = openConversation();
  const { request, resolve } = pendingResponse();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Book it.' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'running' }));
  await startVoice();
  mic.frames(0.06, 0);
  await screen.findByText(/Processing · Speak/);
  const wait = request.mock.calls[2][1]?.signal;
  request.mockResolvedValueOnce(shortAudio()).mockResolvedValueOnce(shortAudio());

  const blocks = { 0: { type: 'text' as const, content: 'I can help. First' } };
  const partial = { turn_id: '1', blocks };
  const working = view({ status: 'working', partial });
  act(() => sockets[1].emit({ type: 'snapshot', ...snapshot({ sequence: 2, view: working }) }));
  await screen.findByText('Speaking');
  const dialog = { id: 'booking', method: 'confirm' as const, title: 'Confirm booking?' };
  act(() =>
    sockets[1].emit({ type: 'snapshot', ...snapshot({ sequence: 3, view: view({ dialog }) }) }),
  );
  expect(mic.stop).toHaveBeenCalledOnce();
  expect(request.mock.calls[3][1]?.signal?.aborted).toBe(true);
  expect(wait?.aborted).toBe(false);

  act(() => sockets[1].emit({ type: 'snapshot', ...snapshot({ sequence: 4, view: view() }) }));
  const reply = 'Booking confirmed.';
  await act(async () => resolve(Response.json({ turn_id: '1', status: 'completed', reply })));
  await screen.findByText('Speaking');
  expect(request.mock.calls[4][1]?.body).toBe(JSON.stringify({ text: reply }));
});

it('interrupts streaming audio without stopping the bot or answering an approval', async () => {
  const mic = liveAudio();
  const sockets = openConversation();
  const { request } = pendingResponse();
  const headers = { 'content-type': 'application/octet-stream' };
  const audio = new Response(new Uint8Array(48_000).fill(20), { headers });
  request
    .mockResolvedValueOnce(Response.json({ text: 'Where?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'queued' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'completed', reply: 'Berlin.' }))
    .mockResolvedValueOnce(audio)
    .mockResolvedValueOnce(Response.json({ text: 'Book it.' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '2', status: 'queued' }));

  await startVoice();
  mic.frames(0.06, 0);
  await screen.findByText('Speaking');
  await vi.waitFor(() => expect(mic.start).toHaveBeenCalledTimes(4));
  mic.feed(0.06, 210);
  mic.feed(0, 500);
  mic.feed(0.017, 500);
  expect(mic.stop).not.toHaveBeenCalled();
  expect(screen.getByText('Speaking')).toBeTruthy();
  mic.feed(0.06, 180);
  mic.feed(0, 40);
  mic.feed(0.06, 210);
  expect(mic.stop).toHaveBeenCalledTimes(4);
  expect(mic.stopTrack).not.toHaveBeenCalled();
  mic.frames(0);
  await screen.findByText(/Processing · Speak/);
  const calls = request.mock.calls;
  expect(calls.filter(([, init]) => init?.method === 'PUT').map(([, init]) => init?.body)).toEqual([
    '{"message":"Where?"}',
    '{"message":"Book it."}',
  ]);
  const wait = calls.at(-1)!;
  const queued_turns = [{ id: '2', message: 'Book it.' }];
  const dialog = { id: 'booking', method: 'confirm' as const, title: 'Confirm booking?' };
  for (const [sequence, current] of [view({ queued_turns }), view({ dialog })].entries()) {
    const update = snapshot({ sequence: sequence + 2, view: current });
    act(() => sockets[1].emit({ type: 'snapshot', ...update }));
    if (sequence === 0) expect(screen.getByText(/Voice message queued/)).toBeTruthy();
    mic.frames(0.06, 0);
  }
  expect(screen.getByText(/Speech does not answer/)).toBeTruthy();
  await click('Mute voice');
  expect(calls.at(-1)).toBe(wait);
  expect(wait[1]?.signal?.aborted).toBe(true);
  expect(mic.stopTrack).toHaveBeenCalledOnce();
  expect(button('Confirm')).toBeTruthy();
  await click('End voice');
  expect(api.endCall).toHaveBeenCalledWith('voice');
  expect(api.startCall).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(screen.getByRole('textbox'));
});

it('reads the lost receipt once on reconnect and ignores the stale acknowledgement', async () => {
  const mic = liveAudio();
  const sockets = voiceSockets();
  const ui = render(<Conversation id="trip" onMetadata={() => {}} />, { wrapper: MemoryRouter });
  act(() => sockets[0].emit({ type: 'snapshot', ...snapshot() }));
  const { request, resolve } = pendingResponse();
  request.mockResolvedValueOnce(Response.json({ text: 'Spoken once.' }));
  await startVoice();
  mic.frames(0.06, 0);
  await vi.waitFor(() => expect(request.mock.calls.at(-1)?.[1]?.method).toBe('PUT'));
  const [path, put] = request.mock.calls.at(-1)!;
  vi.useFakeTimers();
  act(() => sockets[1].close());
  expect(put?.signal?.aborted).toBe(true);
  expect(mic.stopTrack).toHaveBeenCalledOnce();
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  act(() => sockets[2].emit({ type: 'snapshot', ...snapshot({ sequence: 2 }) }));
  const receipt = { turn_id: 'saved', status: 'completed', reply: 'Do not replay.' };
  request.mockResolvedValueOnce(Response.json(receipt));
  await click('Resume voice');
  expect(screen.getByText(/Voice message found/)).toBeTruthy();
  await act(async () => resolve(Response.json(receipt)));
  expect(request.mock.calls.at(-1)).toMatchObject([path, { method: 'GET' }]);
  expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'PUT', 'GET']);
  ui.unmount();
  expect(mic.stopTrack).toHaveBeenCalledTimes(2);
});

it.each([200, 404, 500])(
  'checks an unconfirmed send after hiding the tab (lookup %i)',
  async (status) => {
    const mic = liveAudio();
    openConversation();
    const { request } = pendingResponse();
    request.mockResolvedValueOnce(Response.json({ text: 'Spoken once.' }));
    await startVoice();
    mic.frames(0.06, 0);
    await vi.waitFor(() => expect(request.mock.calls.at(-1)?.[1]?.method).toBe('PUT'));
    const [path, put] = request.mock.calls.at(-1)!;

    const hidden = vi.spyOn(document, 'hidden', 'get');
    for (const value of [true, false]) {
      hidden.mockReturnValue(value);
      act(() => document.dispatchEvent(new Event('visibilitychange')));
    }
    expect(put?.signal?.aborted).toBe(true);
    expect(mic.stopTrack).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(2);

    const body = { turn_id: 'saved', status: 'completed', reply: 'Do not replay.' };
    request.mockResolvedValueOnce(Response.json(body, { status }));
    await startVoice();
    expect(request.mock.calls.at(-1)).toMatchObject([path, { method: 'GET' }]);
    if (status !== 200) {
      expect(screen.getByText(/delivery unconfirmed/i)).toBeTruthy();
      await click('Resume voice');
    }
    expect(screen.getByText('Listening')).toBeTruthy();
    expect(request.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'PUT', 'GET']);
  },
);

it('releases a microphone granted after audio suspends during setup', async () => {
  const mic = liveAudio();
  openConversation();
  let grant!: () => void;
  mic.getUserMedia.mockReturnValueOnce(
    new Promise((resolve) => {
      grant = () => resolve(mic.stream);
    }),
  );

  await startVoice();
  expect(screen.getByText('Starting microphone…')).toBeTruthy();
  mic.suspendAudio();
  expect(screen.getByText(/Audio was interrupted/)).toBeTruthy();
  await act(async () => grant());
  expect(mic.stopTrack).toHaveBeenCalledOnce();
});

it('releases the microphone and stops playback when the audio context suspends', async () => {
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  const headers = { 'content-type': 'application/octet-stream' };
  request
    .mockResolvedValueOnce(Response.json({ text: 'Where?' }))
    .mockResolvedValueOnce(Response.json({ turn_id: '1', status: 'completed', reply: 'Berlin.' }))
    .mockResolvedValueOnce(new Response(new Uint8Array(48_000).fill(20), { headers }));

  await startVoice();
  mic.frames(0.06, 0);
  await vi.waitFor(() => expect(mic.start).toHaveBeenCalledTimes(4));
  mic.suspendAudio();
  expect(mic.stop).toHaveBeenCalledTimes(4);
  expect(mic.stopTrack).toHaveBeenCalledOnce();
  expect(request.mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(true);
  await click('Resume voice');
  expect(screen.getByText('Listening')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(3);
});
