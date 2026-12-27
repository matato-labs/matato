import type { DecisionService } from '../../domain/decisions/index.ts';
import { capText, waitingStatuses, type Sessions, type Turn } from '../../domain/sessions/index.ts';
import { voiceLimit, type VoiceReceipt } from '../../shared/speech.ts';
import type { HttpApp } from '../httpLifecycle.ts';
import { httpOnly } from '../webSocketTransport.ts';
import { ApiError } from './errors.ts';
import { noStore, validate } from './input.ts';
import { idParams, object, text } from './schema.ts';

const path = '/api/ui/sessions/:id/voice/:utterance';
const uuid = '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
const utterance = { ...text, pattern: uuid };
const params = object({ id: { ...text, minLength: 1 }, utterance }, ['id', 'utterance']);
const message = { ...text, pattern: '\\S', maxLength: voiceLimit };
const body = object({ message }, ['message']);
const query = object({ wait: { const: '1' } });

function receipt({ id, status, result }: Turn): VoiceReceipt {
  const data: VoiceReceipt = { turn_id: id, status };
  if (status !== 'completed' || result?.role !== 'assistant' || result.stopReason === 'toolUse')
    return data;

  const { content } = result;
  const reply =
    typeof content === 'string'
      ? content
      : content?.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n\n');
  if (reply) data.reply = capText(reply);
  return data;
}

export function registerVoiceTurns(app: HttpApp, sessions: Sessions, decisions: DecisionService) {
  const lifecycle = validate({ params: idParams, query: object({}) });
  app.post('/api/ui/sessions/:id/calls', noStore, lifecycle, (c) =>
    c.json(
      { id: sessions.startCall(c.req.param('id')), decisions: !!decisions.settings().provider },
      201,
    ),
  );
  app.post('/api/ui/sessions/:id/hang-up', noStore, lifecycle, (c) => {
    sessions.endCall(c.req.param('id'));
    return c.body(null, 204);
  });

  const offer = validate<{ sdp: string }>(
    {
      params: idParams,
      query: object({}),
      body: object({ sdp: { type: 'string', pattern: '^v=0\\r?\\n', maxLength: 32768 } }, ['sdp']),
    },
    { limit: 48 * 1024 },
  );
  app.post('/api/ui/sessions/:id/native-voice', httpOnly, noStore, offer, async (c) => {
    try {
      const sdp = await sessions.nativeVoice(c.req.param('id'), c.req.valid('json').sdp);
      return c.json({ sdp });
    } catch {
      throw new ApiError(
        409,
        'Native voice could not connect. Select Codex as the harness and check your ChatGPT login and voice access.',
      );
    }
  });

  const input = { params, body, query: object({}) };
  const submit = validate<{ message: string }>(input, { limit: 96 * 1024 });
  app.put(path, noStore, submit, (c) => {
    if (c.req.raw.signal.aborted || c.env.outgoing.destroyed)
      throw new ApiError(408, 'Voice request cancelled.');

    const { id, utterance } = c.req.param();
    const turn = sessions.submitVoicePrompt(id, utterance, c.req.valid('json').message.trim());
    if (typeof turn === 'string') throw new ApiError(409, turn);
    return c.json(receipt(turn), 202);
  });

  // Long polling observes the durable turn; disconnecting cancels only this wait.
  let waiting = 0;
  const lookup = validate<never, { wait?: '1' }>({ params, query });
  app.get(path, noStore, lookup, async (c) => {
    const { id, utterance } = c.req.param();
    const find = () => {
      const turn = sessions.findVoicePrompt(id, utterance);
      if (turn?.session_id !== id) throw new ApiError(404, 'Voice message not found.');
      return turn;
    };

    const turn = find();
    if (!c.req.valid('query').wait || !waitingStatuses.includes(turn.status))
      return c.json(receipt(turn));
    if (waiting >= 16) throw new ApiError(429, 'Too many voice status requests.');

    const client = c.req.raw.signal;
    const deadline = AbortSignal.timeout(20_000);
    const signal = AbortSignal.any([client, deadline]);
    waiting++;
    try {
      return c.json(receipt(await sessions.waitTurn(turn.id, { signal })));
    } catch {
      if (client.aborted) throw new ApiError(408, 'Voice status request cancelled.');
      if (deadline.aborted) return c.json(receipt(find()));
      throw new ApiError(409, 'Voice status changed. Review the conversation.');
    } finally {
      waiting--;
    }
  });
}
