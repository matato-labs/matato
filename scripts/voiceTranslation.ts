import type { Browser } from 'playwright';

// A separate interpreter experiment. Never translate a user's instructions on their way to Pi.
const endpoint = 'https://api.openai.com/v1/realtime/translations';

async function answer(key: string, sdp: string) {
  const signal = AbortSignal.timeout(15_000);
  const secret = await fetch(`${endpoint}/client_secrets`, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      session: { model: 'gpt-realtime-translate', audio: { output: { language: 'es' } } },
    }),
  });
  if (!secret.ok) throw new Error(`Translation session failed (${secret.status})`);
  const { value } = (await secret.json()) as { value: string };
  const response = await fetch(`${endpoint}/calls`, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { Authorization: `Bearer ${value}`, 'Content-Type': 'application/sdp' },
    body: sdp,
  });
  if (!response.ok) throw new Error(`Translation negotiation failed (${response.status})`);
  return response.text();
}

export async function translateSample(browser: Browser, key: string, clip: string) {
  const page = await browser.newPage();
  await page.exposeFunction('answer', (sdp: string) => answer(key, sdp));
  const result = await page.evaluate(async (data) => {
    const host = window as Window & { answer?(sdp: string): Promise<string> };
    if (!host.answer) throw new Error('Missing translation gateway');
    const peer = new RTCPeerConnection();
    const channel = peer.createDataChannel('oai-events');
    const context = new AudioContext();
    await context.resume();
    const source = context.createBufferSource();
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    source.buffer = await context.decodeAudioData(bytes.buffer);
    // Stream trailing silence too, so translation can drain after the last spoken word.
    const duration = Math.round(source.buffer.duration * 1000);
    const destination = context.createMediaStreamDestination();
    const silence = context.createConstantSource();
    silence.offset.value = 0;
    silence.connect(destination);
    silence.start();
    source.connect(destination);
    peer.addTrack(destination.stream.getAudioTracks()[0]);
    const sink = new Audio();
    sink.muted = true;
    sink.autoplay = true;
    const analyser = context.createAnalyser();
    peer.ontrack = ({ track }) => {
      sink.srcObject = new MediaStream([track]);
      context.createMediaStreamSource(sink.srcObject).connect(analyser);
    };
    let text = '';
    let firstTextMs: number | undefined;
    let firstAudioMs: number | undefined;
    const samples = new Float32Array(analyser.fftSize);
    await peer.setLocalDescription(await peer.createOffer());
    const sdp = await host.answer(peer.localDescription!.sdp);
    await peer.setRemoteDescription({ type: 'answer', sdp });
    if (channel.readyState !== 'open')
      await new Promise<void>((resolve, reject) => {
        channel.onopen = () => resolve();
        setTimeout(() => reject(new Error('Interpreter connection timed out')), 10_000);
      });
    channel.onmessage = ({ data }) => {
      const event: { type: string; delta: string } = JSON.parse(data);
      if (event.type !== 'session.output_transcript.delta') return;
      text += event.delta;
      if (text.trim()) firstTextMs ??= Math.round(performance.now() - start);
    };
    const start = performance.now();
    source.start();
    const check = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      if (samples.some((value) => Math.abs(value) > 0.003))
        firstAudioMs ??= Math.round(performance.now() - start);
    }, 20);
    await new Promise((resolve) => setTimeout(resolve, duration + 5_000));
    clearInterval(check);
    peer.close();
    await context.close();
    return { duration, firstTextMs, firstAudioMs, text };
  }, clip);
  await page.close();
  console.info('Spanish interpretation of synthetic sample', result);
}
