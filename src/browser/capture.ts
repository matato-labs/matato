import type { CDPSession } from 'playwright';

import type { BrowserFrame, BrowserSize } from '../shared/browser.ts';

type CapturedFrame = Omit<BrowserFrame, 'generation' | 'browserId' | 'sequence'>;
type ScreencastFrame = {
  sessionId: number;
  data: string;
  metadata: { deviceWidth: number; deviceHeight: number };
};

/** One latest-only queue per visible target. All pixels remain in memory. */
export class BrowserCapture {
  private pending?: CapturedFrame;
  private timer?: ReturnType<typeof setTimeout>;
  private stillTimer?: ReturnType<typeof setInterval>;
  private lastSent = 0;
  private closed = false;
  private takingStill = false;

  constructor(
    private readonly cdp: CDPSession,
    private readonly target: BrowserSize & { targetId: string },
    private readonly send: (frame: CapturedFrame) => void,
    private readonly fail: () => void,
  ) {}

  matches(size: BrowserSize): boolean {
    return this.target.width === size.width && this.target.height === size.height;
  }

  // Resizing detaches the old session while an ACK or still can be in flight.
  private readonly reportFailure = (): void => {
    if (!this.closed) this.fail();
  };

  async start(): Promise<void> {
    this.cdp.on('Page.screencastFrame', this.onFrame);
    await this.still();
    await this.cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 60,
      maxWidth: this.target.width,
      maxHeight: this.target.height,
      everyNthFrame: 1,
    });
    this.stillTimer = setInterval(() => void this.still().catch(this.reportFailure), 1500).unref();
  }

  private readonly onFrame = (event: ScreencastFrame): void => {
    // ACK precedes all validation, rate limits, hidden-state and backpressure drops.
    void this.cdp
      .send('Page.screencastFrameAck', { sessionId: event.sessionId })
      .catch(this.reportFailure);
    if (
      event.metadata.deviceWidth !== this.target.width ||
      event.metadata.deviceHeight !== this.target.height
    )
      return;
    this.queue(event.data);
  };

  private async still(): Promise<void> {
    if (this.closed || this.takingStill) return;
    this.takingStill = true;
    try {
      // Detailed desktop pages can exceed the wire limit even when still.
      for (const quality of [75, 40, 15]) {
        const { data } = await this.cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality,
          captureBeyondViewport: false,
        });
        if (this.closed || this.queue(data)) break;
      }
    } finally {
      this.takingStill = false;
    }
  }

  private queue(jpeg: string): boolean {
    if (this.closed || jpeg.length > 666668 || Buffer.byteLength(jpeg, 'base64') > 500_000)
      return false;
    this.pending = {
      ...this.target,
      capturedAt: Date.now(),
      jpeg,
    };
    if (this.timer) return true;
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        const frame = this.pending;
        this.pending = undefined;
        if (this.closed || !frame) return;
        this.lastSent = Date.now();
        this.send(frame);
      },
      Math.max(0, 100 - (Date.now() - this.lastSent)),
    ).unref();
    return true;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.stillTimer);
    this.pending = undefined;
    await this.cdp.send('Page.stopScreencast').catch(() => {});
    this.cdp.off('Page.screencastFrame', this.onFrame);
    await this.cdp.detach().catch(() => {});
  }
}
