import { afterEach, expect, it, vi } from 'vitest';

import { VoiceDraft } from '../../../src/ui/hooks/voiceDraft.ts';
import { pendingResponse } from '../../support/ui/conversation.tsx';

const audio = new Blob(['speech'], { type: 'audio/wav' });

function recording(decisions = true) {
  vi.useFakeTimers();
  const send = vi.fn();
  const fail = vi.fn();
  const ignored = vi.fn();
  const draft = new VoiceDraft({ update: vi.fn(), send, fail, ignored }, decisions);
  return { draft, send, fail, ignored, ...pendingResponse() };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('waits for more speech and classifies all segments together at the next pause', async () => {
  const { draft, request, send, ignored } = recording();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Can you check' }))
    .mockResolvedValueOnce(Response.json({ text: 'the' }))
    .mockResolvedValueOnce(Response.json({ choice: 'wait' }))
    .mockResolvedValueOnce(Response.json({ text: 'deployment from yesterday?' }))
    .mockResolvedValueOnce(Response.json({ choice: 'send' }));

  draft.segment(audio);
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(999);

  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[2][0]).toBe('/api/decisions');
  expect(JSON.parse(String(request.mock.calls[2][1]?.body))).toEqual({
    question: expect.stringContaining('Can you check the'),
    options: ['send', 'wait', 'ignore'],
  });
  expect(draft.waiting).toBe(true);
  expect(send).not.toHaveBeenCalled();
  expect(ignored).not.toHaveBeenCalled();

  draft.resume();
  expect(draft.waiting).toBe(false);
  draft.segment(audio);
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(4);
  draft.quiet(6000);
  draft.quiet(6100);
  await vi.advanceTimersByTimeAsync(5000);

  const message = 'Can you check the deployment from yesterday?';
  expect(request.mock.calls[4][1]?.body).toContain(message);
  expect(send).toHaveBeenCalledExactlyOnceWith(message, 6000);
});

it('rechecks the whole draft once after a second without more speech', async () => {
  const { draft, request, send } = recording();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Check' }))
    .mockResolvedValueOnce(Response.json({ text: 'the deployment.' }))
    .mockResolvedValueOnce(Response.json({ choice: 'wait' }))
    .mockResolvedValueOnce(Response.json({ choice: 'send' }));

  draft.segment(audio);
  draft.segment(audio);
  expect(draft.pauseMs).toBe(1000);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(999);
  expect(request.mock.calls[0][0]).toBe('/api/ui/speech/live-transcriptions');
  expect(request).toHaveBeenCalledTimes(3);
  expect(send).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  expect(request.mock.calls[3][1]?.body).toContain('Another second');
  expect(request.mock.calls[3][1]?.body).toContain('Check the deployment.');
  expect(send).toHaveBeenCalledExactlyOnceWith('Check the deployment.', 100);
});

it('does not poll or force a send after two waits', async () => {
  const { draft, request, send, ignored } = recording();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Show me the' }))
    .mockImplementation(async () => Response.json({ choice: 'wait' }));
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(10000);

  expect(request).toHaveBeenCalledTimes(3);
  expect(draft.waiting).toBe(true);
  expect(send).not.toHaveBeenCalled();
  expect(ignored).not.toHaveBeenCalled();
});

it('keeps waiting if the next segment adds no words', async () => {
  const { draft, request, ignored, send } = recording();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Can you check the' }))
    .mockResolvedValueOnce(Response.json({ choice: 'wait' }))
    .mockResolvedValueOnce(Response.json({ text: '' }));
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(0);

  draft.resume();
  draft.segment(audio);
  draft.quiet(200);
  await vi.advanceTimersByTimeAsync(5000);

  expect(request).toHaveBeenCalledTimes(3);
  expect(draft.waiting).toBe(true);
  expect(draft.text).toBe('Can you check the');
  expect(send).not.toHaveBeenCalled();
  expect(ignored).not.toHaveBeenCalled();
});

it('discards unrelated speech without sending it or including it in a later turn', async () => {
  const { draft, request, ignored, send } = recording();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Pass the salt, Anna.' }))
    .mockResolvedValueOnce(Response.json({ choice: 'ignore' }))
    .mockResolvedValueOnce(Response.json({ text: 'What time is it?' }))
    .mockResolvedValueOnce(Response.json({ choice: 'send' }));

  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(5000);
  expect(ignored).toHaveBeenCalledOnce();
  expect(draft.text).toBe('');
  expect(send).not.toHaveBeenCalled();

  draft.resume();
  draft.segment(audio);
  draft.quiet(6000);
  await vi.advanceTimersByTimeAsync(0);
  expect(send).toHaveBeenCalledExactlyOnceWith('What time is it?', 6000);
});

it('does not request a decision for an empty transcript', async () => {
  const { draft, request, ignored, send } = recording();
  request.mockResolvedValueOnce(Response.json({ text: '  ' }));
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(0);

  expect(request).toHaveBeenCalledOnce();
  expect(ignored).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});

it('aborts a stale decision without blocking the next transcription or sending twice', async () => {
  const { draft, request, send, resolve } = recording();
  request.mockResolvedValueOnce(Response.json({ text: 'Find a train.' }));
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(0);

  draft.resume();
  expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  request
    .mockResolvedValueOnce(Response.json({ text: 'To Paris.' }))
    .mockResolvedValueOnce(Response.json({ choice: 'send' }));
  draft.segment(audio);
  draft.quiet(200);
  await vi.advanceTimersByTimeAsync(0);
  expect(send).toHaveBeenCalledExactlyOnceWith('Find a train. To Paris.', 200);

  resolve(Response.json({ choice: 'send' }));
  await vi.advanceTimersByTimeAsync(5000);
  expect(send).toHaveBeenCalledOnce();
});

it('does not fall back to sending after the draft is cancelled', async () => {
  const { draft, request, send, resolve, ignored, fail } = recording();
  request.mockResolvedValueOnce(Response.json({ text: 'Do not send.' }));
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(0);

  draft.cancel();
  expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  resolve(new Response(null, { status: 503 }));
  await vi.advanceTimersByTimeAsync(5000);

  expect(send).not.toHaveBeenCalled();
  expect(ignored).not.toHaveBeenCalled();
  expect(fail).not.toHaveBeenCalled();
});

it('does not forward unclassified speech if the provider fails', async () => {
  const { draft, request, send, ignored } = recording();
  request
    .mockResolvedValueOnce(Response.json({ text: 'Book it.' }))
    .mockResolvedValueOnce(new Response(null, { status: 502 }));
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(0);
  expect(send).not.toHaveBeenCalled();
  expect(ignored).toHaveBeenCalledWith(expect.stringContaining('Nothing was sent'));
});

it('uses the usual pause without contacting Decisions when turned off', async () => {
  const { draft, request, send, fail } = recording(false);
  request.mockResolvedValueOnce(Response.json({ text: 'Where?' }));
  draft.segment(audio);
  await vi.advanceTimersByTimeAsync(0);
  expect(draft.pauseMs).toBe(850);
  expect(send).not.toHaveBeenCalled();

  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledExactlyOnceWith('Where?', 100);
  expect(fail).not.toHaveBeenCalled();
});

it('bounds decision latency even when a late response ignores cancellation', async () => {
  const { draft, request, resolve, send, ignored } = recording();
  request.mockResolvedValueOnce(Response.json({ text: 'Go ahead.' }));
  draft.segment(audio);
  draft.quiet(100);
  await vi.advanceTimersByTimeAsync(1000);
  expect(send).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(2500);
  expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect(ignored).toHaveBeenCalledOnce();
  resolve(Response.json({ choice: 'send' }));
  await vi.advanceTimersByTimeAsync(0);
  expect(send).not.toHaveBeenCalled();
});
