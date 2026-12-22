import { fn, spyOn } from 'jest-mock';

import { createSpeechService } from '../../src/domain/speech/index.ts';
import { registerErrors } from '../../src/server/api/errors.ts';
import { registerSpeech } from '../../src/server/api/speech.ts';
import { createHttpServer } from '../../src/server/httpLifecycle.ts';
import { protectLocalServer } from '../../src/server/security.ts';
import { openaiSpeech } from '../../src/providers/openai/index.ts';

export async function startSpeech(
  onClose: (cleanup: () => Promise<void>) => void,
  rewriteEnabled?: boolean,
) {
  const clientFetch = globalThis.fetch;
  const provider = spyOn(globalThis, 'fetch').mockRejectedValue(
    new Error('Unexpected provider request'),
  );
  const fetchSecret = fn((name: string) => {
    if (name !== 'OPENAI_API_KEY') throw new Error('Unexpected credential');
    return 'saved-token';
  });
  const diagnostics = fn();
  const speak = fn<typeof openaiSpeech.speak>().mockRejectedValue(new Error('Unexpected playback'));
  const correctTranscript = fn(async (text: string, _signal: AbortSignal) => text);
  const speech = createSpeechService({
    fetchSecret,
    rewriteEnabled,
    correctTranscript,
    provider: { ...openaiSpeech, speak },
  });
  const server = createHttpServer();
  protectLocalServer(server.app);
  registerErrors(server.app, diagnostics);
  registerSpeech(server.app, speech);
  onClose(async () => {
    speech.close();
    provider.mockRestore();
    await server.close();
  });
  const url = `${await server.listen(0)}/api/ui/speech`;
  const post = (path: string, init: RequestInit) =>
    clientFetch(`${url}/${path}`, { ...init, method: 'POST' });
  const playback = (text: string, signal?: AbortSignal) =>
    post('playback', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
  return { post, playback, speech, correctTranscript, fetchSecret, provider, speak, diagnostics };
}
