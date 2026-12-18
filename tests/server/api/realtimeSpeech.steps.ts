import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { startSpeech } from '../../support/speech.ts';

interface Gateway {
  speech: Awaited<ReturnType<typeof startSpeech>>;
  close: () => Promise<void>;
  response: Response;
}

const sdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n';
const answer = 'v=0\r\na=setup:active\r\n';

Given<Gateway>('a protected speech gateway for WebRTC', async function () {
  this.speech = await startSpeech((close) => (this.close = close));
});

After<Gateway>('@realtimeSpeech', async function () {
  await this.close?.();
});

function offer(world: Gateway, options = {}) {
  return world.speech.post('live-webrtc', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sdp, ...options }),
  });
}

When<Gateway>('the browser offers a live audio track', async function () {
  this.speech.provider.mockResolvedValueOnce(new Response(answer, { status: 201 }));
  this.response = await offer(this);
});

Then<Gateway>('the gateway returns only the SDP answer without caching', async function () {
  expect(this.response.status).toBe(200);
  expect(this.response.headers.get('cache-control')).toBe('no-store');
  expect(await this.response.json()).toEqual({ sdp: answer });
});

Then<Gateway>(
  'OpenAI receives a manual turn session with live transcription and realtime speech',
  function () {
    const [[url, init]] = this.speech.provider.mock.calls;
    expect(url).toBe('https://api.openai.com/v1/realtime/calls');
    expect(init).toMatchObject({
      redirect: 'error',
      headers: { Authorization: 'Bearer saved-token' },
    });
    if (!(init?.body instanceof FormData)) throw new Error('Expected multipart offer');
    expect(init.body.get('sdp')).toBe(sdp);
    expect(JSON.parse(String(init.body.get('session')))).toEqual({
      type: 'realtime',
      model: 'gpt-realtime-2.1-mini',
      audio: {
        input: { transcription: { model: 'gpt-live-transcribe' }, turn_detection: null },
        output: { voice: 'marin' },
      },
    });
  },
);

When<Gateway>('the browser adds a model override to the offer', async function () {
  this.response = await offer(this, { model: 'other' });
});

Then<Gateway>('the gateway rejects the offer before reading credentials', function () {
  expect(this.response.status).toBe(422);
  expect(this.speech.fetchSecret).not.toHaveBeenCalled();
  expect(this.speech.provider).not.toHaveBeenCalled();
});

When<Gateway>('OpenAI rejects the WebRTC offer', async function () {
  this.speech.provider.mockResolvedValueOnce(new Response('saved-token', { status: 401 }));
  this.response = await offer(this);
});

Then<Gateway>('the browser receives a safe speech error', async function () {
  expect(this.response.status).toBe(502);
  expect(await this.response.json()).toEqual({
    error: 'OpenAI rejected the saved token. Replace it in Settings → Voice.',
  });
});
