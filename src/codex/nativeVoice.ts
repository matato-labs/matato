import type { CodexClient, JsonObject } from './client.ts';

/** A single WebRTC attachment to an ephemeral call thread. */
export class NativeVoice {
  private answer?: (sdp: string) => void;
  private closed?: () => void;
  private finished = false;
  private started = false;
  active = false;

  constructor(
    private client: Pick<CodexClient, 'request' | 'fail'>,
    private thread: () => string,
  ) {}

  async connect(sdp: string, history: Array<{ role: string; text: string }>) {
    if (this.active || this.finished) throw new Error('Voice call already used');
    this.active = true;
    const result = new Promise<string>((resolve) => {
      this.answer = resolve;
    });
    const timeout = setTimeout(() => this.answer?.(''), 20_000);
    try {
      await this.checkLogin();
      if (this.finished) throw new Error('Call ended');
      this.started = true;
      await this.client.request('thread/realtime/start', {
        threadId: this.thread(),
        version: 'v3',
        outputModality: 'audio',
        transport: { type: 'webrtc', sdp },
        initialItems: history.map(({ role, text }) => ({
          role: role === 'user' ? 'user' : 'assistant',
          text,
        })),
      });
      const answer = await result;
      if (!answer || this.finished) throw new Error('Native voice unavailable');
      return answer;
    } finally {
      clearTimeout(timeout);
      this.answer = undefined;
    }
  }

  private async checkLogin() {
    const { account } = await this.client.request('account/read', {});
    if (
      !account ||
      typeof account !== 'object' ||
      Array.isArray(account) ||
      account.type !== 'chatgpt'
    )
      throw new Error('ChatGPT login required');
  }

  notify(method: string, params: JsonObject) {
    if (method === 'thread/realtime/sdp' && typeof params.sdp === 'string')
      this.answer?.(params.sdp);
    if (method === 'thread/realtime/error' || method === 'thread/realtime/closed') {
      if (!this.finished && !this.answer) this.client.fail(new Error('Native voice disconnected'));
      this.answer?.('');
      this.finished = true;
      this.closed?.();
    }
  }

  async stop() {
    if (!this.active || this.finished) return;
    this.finished = true;
    this.answer?.('');
    if (!this.started) return;
    const done = new Promise<void>((resolve) => {
      this.closed = resolve;
    });
    const timer = setTimeout(() => this.closed?.(), 3000);
    try {
      await this.client.request('thread/realtime/stop', { threadId: this.thread() });
      await done;
    } finally {
      clearTimeout(timer);
    }
  }
}
