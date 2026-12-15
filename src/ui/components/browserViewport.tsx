import { useLayoutEffect, useRef } from 'react';

import {
  minBrowserEdge,
  maxBrowserEdge,
  type BrowserDialog,
  type BrowserFrame,
} from '../../shared/browser.ts';

import type { BrowserViewer } from '../hooks/browserViewer.ts';
import { useBrowserInput } from '../hooks/useBrowserInput.ts';

import { BrowserDialogControls } from './browserControls.tsx';

type ViewportProps = {
  viewer: BrowserViewer;
  frame: BrowserFrame | null;
  dialog?: BrowserDialog;
  enabled: boolean;
};

export function BrowserViewport(props: ViewportProps) {
  const { viewer, frame } = props;
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!panel.current || typeof ResizeObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(([entry]) => {
      clearTimeout(timer);
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width <= 0 || height <= 0) return;
      const scale = Math.min(1, maxBrowserEdge / Math.max(width, height));
      timer = setTimeout(
        () =>
          viewer.resize({
            width: Math.max(minBrowserEdge, Math.round(width * scale)),
            height: Math.max(minBrowserEdge, Math.round(height * scale)),
          }),
        120,
      );
    });
    observer.observe(panel.current);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [viewer]);

  return (
    <div ref={panel} className="relative min-h-0 flex-1 [container-type:size]">
      {frame ? (
        <BrowserPixels {...props} frame={frame} />
      ) : (
        <p className="px-4 py-8 text-sm text-muted">Waiting for the current tab image…</p>
      )}
    </div>
  );
}

function BrowserPixels({
  viewer,
  frame,
  dialog,
  enabled,
}: ViewportProps & { frame: BrowserFrame }) {
  const image = useRef<HTMLImageElement>(null);
  const input = useBrowserInput(viewer, image, !!dialog);
  const src = `data:image/jpeg;base64,${frame.jpeg}`;
  const loaded = () => {
    const node = image.current;
    if (
      node?.complete &&
      node.currentSrc === src &&
      node.naturalWidth === frame.width &&
      node.naturalHeight === frame.height
    )
      viewer.displayed(frame);
  };

  // Identical still frames reuse the loaded image and do not dispatch another load event.
  useLayoutEffect(loaded, [frame, viewer]);

  return (
    <>
      <img
        ref={image}
        src={src}
        width={frame.width}
        height={frame.height}
        style={{ width: `min(100cqw, ${(100 * frame.width) / frame.height}cqh)` }}
        alt="Bot browser viewport"
        draggable={false}
        tabIndex={enabled ? 0 : -1}
        aria-keyshortcuts="Shift+Escape"
        data-browser-input="true"
        className={`absolute inset-0 m-auto h-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${enabled ? 'touch-none cursor-crosshair' : ''} ${dialog ? 'pointer-events-none' : ''}`}
        onLoad={loaded}
        onPointerDown={(event) => {
          if (!dialog) input.pointer(event, 'down');
        }}
        onPointerUp={(event) => input.pointer(event, 'up')}
        onPointerCancel={input.cancelPointer}
        onLostPointerCapture={input.cancelPointer}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (!dialog) input.key(event, 'down');
        }}
        onKeyUp={(event) => input.key(event, 'up')}
        onBlur={(event) => viewer.releaseHeld(event.currentTarget.getBoundingClientRect())}
        onCompositionStart={input.composition}
        onPaste={(event) => {
          if (dialog || !viewer.canInput()) return;
          event.preventDefault();
          viewer.input(
            { kind: 'text', text: event.clipboardData.getData('text/plain').slice(0, 4096) },
            event.currentTarget.getBoundingClientRect(),
          );
        }}
      />
      {dialog && (
        <BrowserDialogControls
          key={`${frame.browserId}:${frame.generation}:${frame.targetId}:${dialog.id}`}
          dialog={dialog}
          viewer={viewer}
          image={image}
          enabled={enabled}
        />
      )}
      {input.notice && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-0 bottom-0 bg-base-100 px-4 py-2 text-xs text-warning"
        >
          {input.notice}
        </p>
      )}
    </>
  );
}
