import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import { expect } from 'expect';
import { spyOn } from 'jest-mock';
import { eventually } from '../../support/eventually.ts';
import { startSpeech as createSpeechFixture } from '../../support/speech.ts';
import { createChannelBed } from '../../support/channels/fixtures.ts';
import { expectDatabaseRedacted } from '../../support/security/storage.ts';

async function submitDisallowedSpeechRequests(this: ScenarioWorld) {
  const defer = this.resources.defer.bind(this.resources);

  const bed = await createSpeechFixture(defer);
  const max = 10 * 1024 * 1024;
  const postRecording = (bytes: BlobPart, type: string, origin?: string) => {
    const request = {
      duplex: 'half',
      body: new Blob([bytes]).stream(),
      headers: { 'Content-Type': type, ...(origin && { Origin: origin }) },
    };
    return bed.post('transcriptions', request);
  };

  expect((await postRecording('audio', 'audio/webm', 'https://other.invalid')).status).toBe(403);
  expect((await postRecording('audio', 'application/octet-stream')).status).toBe(415);
  expect((await postRecording('', 'audio/webm')).status).toBe(422);
  expect((await postRecording(new Uint8Array(max + 1), 'audio/webm')).status).toBe(413);
  expect((await bed.playback(' \n ')).status).toBe(422);
  expect((await bed.playback('a'.repeat(2001))).status).toBe(422);
  expect((await bed.playback(`${'😀'.repeat(500)}a`)).status).toBe(422);
  const override = await bed.post('playback', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Speak', provider: 'openai' }),
  });
  expect(override.status).toBe(422);
  expect(bed.fetchSecret).not.toHaveBeenCalled();

  bed.provider.mockResolvedValue(Response.json({ text: 'Full recording' }));
  const largest = await postRecording(new Uint8Array(max), 'audio/webm');
  expect(largest.status).toBe(200);
  expect(await largest.json()).toEqual({ text: 'Full recording' });
  const form = await new Request(...bed.provider.mock.calls[0]).formData();
  return { form, max };
}
When(
  'I submit disallowed speech requests',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await submitDisallowedSpeechRequests.call(this);
  },
);

Then(
  'Matato rejects disallowed speech input before reading credentials, including oversized chunked recordings',
  { timeout: 45000 },
  async function (this: ResultOf<typeof submitDisallowedSpeechRequests>) {
    const { form, max } = this.result;

    expect((form.get('file') as File).size).toBe(max);
  },
);

async function theSpeechProviderOrCredentialsAreUnavailable(this: ScenarioWorld) {
  const defer = this.resources.defer.bind(this.resources);

  const bed = await createSpeechFixture(defer);
  bed.fetchSecret.mockImplementationOnce(() => {
    throw new Error('private credential store details');
  });
  const transcribe = () =>
    bed.post('transcriptions', { body: new Blob(['speech'], { type: 'audio/wav' }) });
  const missing = await transcribe();
  expect(missing.status).toBe(503);
  expect(await missing.json()).toEqual({
    error: expect.stringMatching(/^Set OPENAI_API_KEY.*credential store\.$/),
  });
  expect(bed.provider).not.toHaveBeenCalled();

  bed.provider.mockResolvedValueOnce(new Response('private provider details', { status: 401 }));
  const denied = await transcribe();
  expect(denied.status).toBe(502);
  expect(await denied.json()).toEqual({
    error: 'OpenAI rejected the saved token. Replace it in Settings → Voice.',
  });

  bed.provider.mockRejectedValue(new Error('saved-token: private reply'));
  const failure = await transcribe();
  return { failure, bed };
}
When(
  'the speech provider or credentials are unavailable',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await theSpeechProviderOrCredentialsAreUnavailable.call(this);
  },
);

Then(
  'Matato explains credential and provider failures without revealing private details',
  { timeout: 45000 },
  async function (this: ResultOf<typeof theSpeechProviderOrCredentialsAreUnavailable>) {
    const { failure, bed } = this.result;

    expect(failure.status).toBe(502);
    expect(await failure.json()).toEqual({
      error: 'Speech provider unavailable. Try again or check Settings → Voice.',
    });
    expect(bed.diagnostics).not.toHaveBeenCalled();
  },
);

async function theTranscriptionProviderReturnsInvalidData(this: ScenarioWorld) {
  const defer = this.resources.defer.bind(this.resources);

  const bed = await createSpeechFixture(defer);
  return { bed };
}
When(
  'the transcription provider returns invalid data',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await theTranscriptionProviderReturnsInvalidData.call(this);
  },
);

Then(
  'Matato rejects malformed or oversized transcripts without returning provider data',
  { timeout: 45000 },
  async function (this: ResultOf<typeof theTranscriptionProviderReturnsInvalidData>) {
    const { bed } = this.result;

    for (const response of [
      Response.json({ text: 42 }),
      Response.json({ text: 'private'.repeat(10_000) }),
      new Response('{"text":"private"}', { headers: { 'content-type': 'text/plain' } }),
    ]) {
      bed.provider.mockResolvedValueOnce(response);
      const result = await bed.post('transcriptions', {
        body: new Blob(['speech'], { type: 'audio/wav' }),
      });
      expect(result.status).toBe(502);
      expect(await result.text()).not.toContain('private');
    }
  },
);

async function saveTheSpeechTokenAndRestart(this: ScenarioWorld) {
  const defer = this.resources.defer.bind(this.resources);

  const bed = await createChannelBed({ environment: { OPENAI_API_KEY: 'environment-decoy' } });
  defer(bed.close);
  const playback = () =>
    bed.request('/api/ui/speech/playback', { method: 'POST', json: { text: 'Hello.' } });
  const transcribe = () =>
    bed.request('/api/ui/speech/transcriptions', {
      method: 'POST',
      body: new Blob(['recording'], { type: 'audio/webm' }),
    });
  for (const request of [playback, transcribe]) {
    const missing = await request();
    expect(missing.status).toBe(503);
    expect(await missing.json()).toEqual({ error: expect.stringContaining('OPENAI_API_KEY') });
  }

  const token = 'prior-openai-token';
  const saved = await bed.request('/api/ui/secrets/OPENAI_API_KEY', {
    method: 'PUT',
    json: { value: token },
  });
  expect(saved.status).toBe(204);
  await bed.restart();

  // Both operations now reach the gateway. The fixture blocks the external provider.
  expect((await playback()).status).toBe(502);
  expect((await transcribe()).status).toBe(502);
  expectDatabaseRedacted(bed, [token], expect);
  return { bed, token };
}
When(
  'I save the speech token and restart',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await saveTheSpeechTokenAndRestart.call(this);
  },
);

Then(
  'both speech operations use the saved OpenAI token without provider setup',
  { timeout: 45000 },
  async function (this: ResultOf<typeof saveTheSpeechTokenAndRestart>) {
    const { bed, token } = this.result;

    expect(bed.cli.stdout + bed.cli.stderr).not.toContain(token);
  },
);

async function saturateSpeechCapacityAndShutDown(this: ScenarioWorld) {
  const defer = this.resources.defer.bind(this.resources);

  const bed = await createSpeechFixture(defer);
  bed.speak.mockReturnValue(new Promise(() => {}));
  const admitted = Array.from({ length: 4 }, () => bed.playback('A reply'));
  await eventually(async () => expect(bed.speak.mock.calls.length).toBe(4));

  const excess = await bed.post('transcriptions', {
    body: new Blob(['recording'], { type: 'audio/webm' }),
  });
  expect(excess.status).toBe(429);
  expect(bed.fetchSecret).toHaveBeenCalledTimes(4);

  bed.speech.close();
  const results = await Promise.all(admitted);
  return { results, bed };
}
When(
  'I saturate speech capacity and shut down',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await saturateSpeechCapacityAndShutDown.call(this);
  },
);

Then(
  'Matato bounds simultaneous speech requests across both operations and cancels admitted work on shutdown',
  { timeout: 45000 },
  async function (this: ResultOf<typeof saturateSpeechCapacityAndShutDown>) {
    const { results, bed } = this.result;

    expect(results.map((response) => response.status)).toEqual([408, 408, 408, 408]);
    expect(bed.speak.mock.calls.every(([, , signal]) => signal.aborted)).toBe(true);
    expect((await bed.playback('After shutdown')).status).toBe(408);
    expect(bed.speak).toHaveBeenCalledTimes(4);
  },
);

async function speechClientsDisconnectOrReachTheDeadline(this: ScenarioWorld) {
  const defer = this.resources.defer.bind(this.resources);

  const bed = await createSpeechFixture(defer);
  bed.speak.mockReturnValue(new Promise(() => {}));
  const client = new AbortController();
  const dropped = bed.playback('First reply', client.signal);
  await eventually(async () => expect(bed.speak.mock.calls.length).toBe(1));
  client.abort();
  await expect(dropped).rejects.toThrow();
  await eventually(async () => expect(bed.speak.mock.calls[0][2].aborted).toBe(true));

  const deadline = new AbortController();
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const timer = spyOn(AbortSignal, 'timeout').mockImplementation((ms) =>
    ms === 60_000 ? deadline.signal : timeout(ms),
  );
  defer(() => timer.mockRestore());
  const waiting = bed.playback('Second reply');
  await eventually(async () => expect(bed.speak.mock.calls.length).toBe(2));
  deadline.abort();
  const expired = await waiting;
  return { expired, bed };
}
When(
  'speech clients disconnect or reach the deadline',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await speechClientsDisconnectOrReachTheDeadline.call(this);
  },
);

Then(
  'Matato cancels the upstream operation on disconnect and releases a stalled request at the speech deadline',
  { timeout: 45000 },
  async function (this: ResultOf<typeof speechClientsDisconnectOrReachTheDeadline>) {
    const { expired, bed } = this.result;

    expect(expired.status).toBe(504);
    expect(await expired.json()).toEqual({ error: expect.stringMatching(/timed out/) });
    expect(bed.speak.mock.calls[1][2].aborted).toBe(true);
    expect(bed.diagnostics).not.toHaveBeenCalled();
  },
);
