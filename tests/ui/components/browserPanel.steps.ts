import { mock } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { browserApi } from '../../../src/ui/browserApi.ts';
import { BrowserViewer } from '../../../src/ui/hooks/browserViewer.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import { browserFrame, browserState, controlBrowser, loadBrowserImage } from '../browserFixture.ts';
import type { DomWorld } from '../dom.steps.ts';

interface BrowserWorld extends DomWorld {
  sockets: ReturnType<typeof controlBrowser>;
}

Given<BrowserWorld>('a browser ready to admit the trip viewer', function () {
  const { mocks } = this.ui;
  mocks.spyOn(browserApi, 'state').mockResolvedValue(browserState());
  mocks.spyOn(browserApi, 'admission').mockResolvedValue({
    token: 'one-use-admission',
    expiresAt: Date.now() + 30000,
  });
  this.sockets = controlBrowser();
});

When<BrowserWorld>('the busy viewer receives two sizes before the first frame', async function () {
  mock.timers.enable({ apis: ['setInterval'] });
  this.cleanup.defer(() => mock.timers.reset());
  const viewer = new BrowserViewer('trip');
  this.cleanup.defer(viewer.stop);
  viewer.start();
  await setImmediate();
  const socket = this.sockets[0];
  socket.state();
  socket.bufferedAmount = 20_000;
  viewer.resize({ width: 900, height: 600 });
  viewer.resize({ width: 1200, height: 800 });
});

Then<BrowserWorld>('no resize is sent during the first second', function () {
  mock.timers.tick(1000);
  expect(this.sockets[0].sent).toHaveLength(1);
});

When<BrowserWorld>('the browser socket drains', function () {
  this.sockets[0].bufferedAmount = 0;
  mock.timers.tick(3000);
});

Then<BrowserWorld>('only the 1200 by 800 resize is sent', function () {
  expect(this.sockets[0].sent.slice(1)).toEqual([{ type: 'resize', width: 1200, height: 800 }]);
});

When<BrowserWorld>('the panel measures 1440 by 810', async function () {
  stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        this.callback(
          [{ target, contentRect: new DOMRect(0, 0, 1440, 810) } as ResizeObserverEntry],
          this,
        );
      }
      unobserve() {}
      disconnect() {}
    },
  );

  this.ui.panel();
  await this.ui.waitFor(() => expect(this.sockets).toHaveLength(1));
  this.ui.act(() => this.sockets[0].state());
});

Then<BrowserWorld>(
  'the viewer requests those dimensions before the first image',
  async function () {
    await this.ui.waitFor(() =>
      expect(this.sockets[0].sent).toContainEqual({ type: 'resize', width: 1440, height: 810 }),
    );
  },
);

When<BrowserWorld>('I click the scaled image at 500 by 210', function () {
  const { act, screen, mocks, fireEvent } = this.ui;
  act(() => this.sockets[0].frame(browserFrame({ width: 1440, height: 810 })));
  const image = screen.getByRole<HTMLImageElement>('img', { name: 'Bot browser viewport' });
  act(() => loadBrowserImage(image));
  mocks.spyOn(image, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 640, 360));
  image.setPointerCapture = () => {};
  image.releasePointerCapture = () => {};

  expect(image.style.width).toContain('100cqw');
  fireEvent.pointerDown(image, { button: 0, clientX: 500, clientY: 210 });
});

Then<BrowserWorld>('the page receives a pointer at 1080 by 405', function () {
  expect(this.sockets[0].sent.at(-1)).toMatchObject({
    scale: 640 / 1440,
    input: { kind: 'pointer', x: 1080, y: 405 },
  });
});
