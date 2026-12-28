import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import { expect } from 'expect';
import { MemoryRouter } from 'react-router-dom';
import { Transcript } from '../../../src/ui/components/transcript.tsx';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { openConversation, pendingResponse } from '../../support/ui/conversation.tsx';
import { snapshot, view } from '../../support/ui/session.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mocks } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { controlSession } from '../../support/ui/socket.ts';

export async function displayHTMLContainingUnsafeMarkup() {
  const { container, getByText } = renderUi(
    <Transcript
      view={view({
        messages: [
          {
            role: 'assistant',
            content:
              '<p>HTML <strong>works</strong> with <em>formatting</em>.</p>\n\n<details><summary>More information</summary>Details here</details>\n\n<script>alert(1)</script><style>body { display: none }</style><iframe src="https://example.com"></iframe><img src="x" onerror="alert(1)"><a href="javascript:alert(1)" onclick="alert(1)">Unsafe link</a>\n\n[Safe link](https://example.com)\n\n<p id="sentinelClobber">Clobber label</p><form name="sentinelForm"><input name="attributes"></form><svg onload="alert(1)"><a xlink:href="javascript:alert(1)">SVG link</a></svg><a href="&#x6a;avascript:alert(1)">Encoded unsafe link</a>',
          },
        ],
      })}
    />,
  );
  return { getByText, container };
}

export async function checkDisplayHTMLContainingUnsafeMarkup({
  getByText,
  container,
}: Awaited<ReturnType<typeof displayHTMLContainingUnsafeMarkup>>) {
  expect(getByText('works').tagName).toBe('STRONG');
  expect(getByText('formatting').tagName).toBe('EM');
  expect(getByText('More information').tagName).toBe('SUMMARY');
  expect(container.querySelector('script, style, iframe, [onerror], [onclick]')).toBeNull();
  expect(getByText('Unsafe link').getAttribute('href')).toBeNull();
  expect(getByText('Safe link').getAttribute('href')).toBe('https://example.com');
  expect(getByText('Safe link').getAttribute('rel')).toBe('noopener noreferrer');
  expect(
    getByText('Safe link')
      .closest('article')
      ?.firstElementChild?.classList.contains('[&_a]:text-secondary'),
  ).toBe(true);
  expect(getByText('Encoded unsafe link').getAttribute('href')).toBeNull();
  expect(getByText('Clobber label').id).toBe('user-content-sentinelClobber');
  expect(container.querySelector('form, [name="attributes"], a[xlink\\:href]')).toBeNull();
  expect(Reflect.get(window, 'sentinelClobber')).toBeUndefined();
}

export async function displayFencedHTMLInAReply() {
  const { container, getByText } = renderUi(
    <Transcript
      view={view({
        messages: [{ role: 'assistant', content: '```html\n<strong>Source only</strong>\n```' }],
      })}
    />,
  );
  return { getByText, container };
}

export async function checkDisplayFencedHTMLInAReply({
  getByText,
  container,
}: Awaited<ReturnType<typeof displayFencedHTMLInAReply>>) {
  expect(getByText('<strong>Source only</strong>').tagName).toBe('CODE');
  expect(container.querySelector('strong')).toBeNull();
}

export async function displayDatedMessagesBesideCopyActions() {
  const timestamp = new Date(2026, 0, 5, 9, 7).getTime();
  const { container } = renderUi(
    <Transcript
      view={view({
        messages: [
          { role: 'user', content: 'Hello', timestamp },
          { role: 'assistant', content: [{ type: 'text', text: 'Hi' }], timestamp },
          { role: 'user', content: 'No date' },
          { role: 'assistant', content: 'String reply', timestamp },
          { role: 'user', content: 'Invalid date', timestamp: Number.NaN },
        ],
      })}
    />,
  );
  const dates = container.querySelectorAll('time');
  expect(dates).toHaveLength(3);
  for (const [index, date] of dates.entries()) {
    expect(date.textContent).toBe('05-01 09:07');
    expect(date.getAttribute('datetime')).toBe(new Date(timestamp).toISOString());
    expect(
      Array.from(date.parentElement!.querySelectorAll('time, button'), (action) =>
        action === date ? 'Date' : action.getAttribute('aria-label'),
      ),
    ).toEqual(index === 0 ? ['Date', 'Copy message'] : ['Copy message', 'Listen', 'Date']);
  }
  return { container };
}

export async function checkDisplayDatedMessagesBesideCopyActions({
  container,
}: Awaited<ReturnType<typeof displayDatedMessagesBesideCopyActions>>) {
  expect(container.querySelectorAll('button[aria-label="Copy message"]')).toHaveLength(5);
}

export async function listenToAndCopyAFormattedReply() {
  const markdown =
    'Edit `src/ui/App.tsx` and `notes.md`. Read the [rail **guide**](https://example.com/private).\n\n`npm test` `process.env.API_KEY` `console.log`\n\n    indented secret\n\n~~~sh\necho secret\n~~~\n\n<pre><code>markup secret</code></pre><script>hidden secret</script><style>body {}</style>\n\n$ npm run test';
  const fetch = mocks.fn<typeof globalThis.fetch>(async () =>
    Response.json({ error: 'Configure playback in Settings.' }, { status: 503 }),
  );
  stubGlobal('fetch', fetch);
  observeAudio();
  const clipboard = mocks.fn<Clipboard['writeText']>().mockResolvedValue(undefined);
  stubGlobal('navigator', { clipboard: { writeText: clipboard } });
  const current = view({
    messages: [
      { role: 'user', content: 'Make the change.' },
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: 'Private thought' },
          { type: 'text', text: markdown },
        ],
      },
      { role: 'user', content: 'Show the command.' },
      { role: 'assistant', content: '```sh\ncat notes.md\n```' },
      { role: 'user', content: 'Try again.' },
      { role: 'assistant', content: 'Not a completed reply', stopReason: 'aborted' },
    ],
  });
  openConversation(current);
  const listen = within(document.body).getByRole('button', { name: 'Listen' });
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(within(listen.parentElement!).getByRole('button', { name: 'Copy message' }));
  await within(document.body).findByText('Copied');
  expect(clipboard).toHaveBeenCalledWith(markdown);

  fireEvent.click(listen);
  return { fetch, listen };
}

export async function checkListenToAndCopyAFormattedReply({
  fetch,
  listen,
}: Awaited<ReturnType<typeof listenToAndCopyAFormattedReply>>) {
  expect((await within(document.body).findByRole('alert')).textContent).toBe(
    'Configure playback in Settings.',
  );
  expect(within(within(document.body).getByRole('log')).queryByRole('alert')).toBeNull();
  expect(fetch).toHaveBeenCalledWith(
    '/api/ui/speech/playback',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ text: 'Edit src/ui/App.tsx and notes.md. Read the rail guide.' }),
    }),
  );
  expect(within(document.body).getByRole('button', { name: 'Listen' })).toBe(listen);
}

function observeAudio() {
  const play = mocks.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const pause = mocks.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const revoke = mocks.fn();
  stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = mocks.fn(() => 'blob:reply');
      static override revokeObjectURL = revoke;
    },
  );
  return { play, pause, revoke };
}

export async function switchRepliesAndLeaveDuringPlayback() {
  const { play, pause, revoke } = observeAudio();
  const first = pendingResponse();
  const messages = [
    { role: 'user', content: 'First question' },
    { role: 'assistant', content: `First reply. ${'More details. '.repeat(30)}` },
    { role: 'user', content: 'Second question' },
    { role: 'assistant', content: 'Second reply' },
  ];
  const { unmount } = renderUi(<Transcript view={view({ messages })} />);
  const [a, b] = within(document.body).getAllByRole('button', { name: 'Listen' });
  fireEvent.click(a!);
  first.request.mockResolvedValueOnce(new Response('second audio'));
  fireEvent.click(b!);
  expect(first.request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
  await act(async () => first.resolve(new Response('stale audio')));
  expect(play).toHaveBeenCalledTimes(1);
  fireEvent.click(within(document.body).getByRole('button', { name: 'Stop playback' }));
  expect(pause.mock.contexts).toContain(play.mock.contexts[0]);
  expect(revoke).toHaveBeenCalledWith('blob:reply');
  expect(within(document.body).getAllByRole('button', { name: 'Listen' })).toHaveLength(2);

  const last = pendingResponse();
  last.request.mockResolvedValueOnce(new Response('opening audio'));
  fireEvent.click(a!);
  await waitFor(() => expect(last.request).toHaveBeenCalledTimes(2));
  unmount();
  expect(last.request.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
  await act(async () => last.resolve(new Response('prefetched audio from previous session')));
  return { play };
}

export async function checkSwitchRepliesAndLeaveDuringPlayback({
  play,
}: Awaited<ReturnType<typeof switchRepliesAndLeaveDuringPlayback>>) {
  expect(play).toHaveBeenCalledTimes(2);
}

export async function aConversationIsCoveredDuringPlayback() {
  const { play, pause, revoke } = observeAudio();
  const { request, resolve } = pendingResponse();
  const sockets = controlSession();
  const conversation = (visible: boolean) => (
    <Conversation id="trip" visible={visible} onMetadata={() => {}} />
  );
  const { rerender } = render(conversation(true), { wrapper: MemoryRouter });
  const current = view({ messages: [{ role: 'assistant', content: 'A reply.' }] });
  act(() => sockets[0]!.emit({ type: 'snapshot', ...snapshot({ view: current }) }));
  fireEvent.click(within(document.body).getByRole('button', { name: 'Listen' }));

  rerender(conversation(false));
  expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await act(async () => resolve(new Response('late audio')));
  expect(play).not.toHaveBeenCalled();

  request.mockResolvedValueOnce(new Response('new audio'));
  rerender(conversation(true));
  fireEvent.click(within(document.body).getByRole('button', { name: 'Listen' }));
  await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
  rerender(conversation(false));
  return { pause, play, revoke, sockets };
}

export async function checkAConversationIsCoveredDuringPlayback({
  pause,
  play,
  revoke,
  sockets,
}: Awaited<ReturnType<typeof aConversationIsCoveredDuringPlayback>>) {
  expect(pause.mock.contexts).toContain(play.mock.contexts[0]);
  expect(revoke).toHaveBeenCalledWith('blob:reply');
  expect(sockets).toHaveLength(1);
}

export async function listenToAMultisentenceAnswer() {
  const { play } = observeAudio();
  const { request, resolve } = pendingResponse();
  request.mockResolvedValueOnce(new Response('opening audio'));
  const first = 'Start here.';
  const middle = `Next step. ${'😀'.repeat(495)}.`;
  const last = 'Last sentence.';
  const content = `${first} ${middle} ${last}`;
  renderUi(<Transcript view={view({ messages: [{ role: 'assistant', content }] })} />);
  fireEvent.click(within(document.body).getByRole('button', { name: 'Listen' }));
  await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
  expect(request.mock.calls.map(([, options]) => options?.body)).toEqual([
    JSON.stringify({ text: first }),
    JSON.stringify({ text: middle }),
  ]);
  const audio = play.mock.contexts[0] as HTMLAudioElement;
  await act(async () => resolve(new Response('middle audio')));
  expect(play).toHaveBeenCalledTimes(1);

  const lastAudio = pendingResponse();
  fireEvent.ended(audio);
  await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  expect(lastAudio.request.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ text: last }));
  await act(async () => fireEvent.ended(audio));
  expect(play).toHaveBeenCalledTimes(2);
  await act(async () => lastAudio.resolve(new Response('last audio')));
  expect(play).toHaveBeenCalledTimes(3);
  fireEvent.ended(audio);
}

export async function checkListenToAMultisentenceAnswer() {
  await within(document.body).findByRole('button', { name: 'Listen' });
}

export async function listenToALongUnicodeWord() {
  const { play } = observeAudio();
  const request = mocks.fn<typeof fetch>(async () => new Response('audio'));
  stubGlobal('fetch', request);
  const word = '😀'.repeat(501);
  const content = `Start here. ${word}`;
  renderUi(<Transcript view={view({ messages: [{ role: 'assistant', content }] })} />);

  fireEvent.click(within(document.body).getByRole('button', { name: 'Listen' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const audio = play.mock.contexts[0] as HTMLAudioElement;
  expect(request.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ text: '😀'.repeat(500) }));
  fireEvent.ended(audio);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(request.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ text: '😀' }));
  fireEvent.ended(audio);
  await waitFor(() => expect(play).toHaveBeenCalledTimes(3));
  fireEvent.ended(audio);
}

export async function checkListenToALongUnicodeWord() {
  await within(document.body).findByRole('button', { name: 'Listen' });
}

export async function prefetchFailsDuringPlayback() {
  const { play, pause } = observeAudio();
  const { request, resolve } = pendingResponse();
  request.mockResolvedValueOnce(new Response('opening audio'));
  const content = `Start here. ${'More details. '.repeat(30)}`;
  openConversation(view({ messages: [{ role: 'assistant', content }] }));

  fireEvent.click(within(document.body).getByRole('button', { name: 'Listen' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await act(async () => {
    resolve(Response.json({ error: 'Playback unavailable.' }, { status: 503 }));
  });
  expect(within(document.body).queryByRole('alert')).toBeNull();
  expect(pause).not.toHaveBeenCalled();

  fireEvent.ended(play.mock.contexts[0] as HTMLAudioElement);
  return { play };
}

export async function checkPrefetchFailsDuringPlayback({
  play,
}: Awaited<ReturnType<typeof prefetchFailsDuringPlayback>>) {
  expect((await within(document.body).findByRole('alert')).textContent).toBe(
    'Playback unavailable.',
  );
  expect(within(document.body).getByRole('link', { name: 'Open speech settings' })).toBeDefined();
  expect(within(document.body).getByRole('button', { name: 'Listen' })).toBeDefined();
  expect(play).toHaveBeenCalledTimes(1);
}

export async function thePlayingSegmentFails() {
  const { play } = observeAudio();
  const { request, resolve } = pendingResponse();
  request.mockResolvedValueOnce(new Response('opening audio'));
  const content = `Start here. ${'More details. '.repeat(30)}`;
  openConversation(view({ messages: [{ role: 'assistant', content }] }));

  fireEvent.click(within(document.body).getByRole('button', { name: 'Listen' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const signal = request.mock.calls[1]?.[1]?.signal;
  expect(signal?.aborted).toBe(false);
  act(() => {
    fireEvent.error(play.mock.contexts[0] as HTMLAudioElement);
    expect(signal?.aborted).toBe(true);
  });

  await act(async () => resolve(new Response('late audio')));
  return { play };
}

export async function checkThePlayingSegmentFails({
  play,
}: Awaited<ReturnType<typeof thePlayingSegmentFails>>) {
  expect(within(document.body).getByRole('button', { name: 'Listen' })).toBeDefined();
  expect(within(document.body).getAllByRole('alert')).toHaveLength(1);
  expect(play).toHaveBeenCalledTimes(1);
}

export async function aTranscriptStartsAndFinishesATurn() {
  const idle = view({ messages: [{ role: 'user', content: 'Check travel alerts.' }] });
  const { rerender } = render(<Transcript view={idle} />);
  const log = within(document.body).getByRole('log');

  expect(within(log).queryByText('Working')).toBeNull();

  rerender(<Transcript view={{ ...idle, status: 'working' }} />);

  expect(within(document.body).getByRole('log')).toBe(log);
  expect(within(log).getByText('Working').closest('[aria-hidden="true"]')).toBeNull();

  rerender(<Transcript view={idle} />);
  return { log };
}

export async function checkATranscriptStartsAndFinishesATurn({
  log,
}: Awaited<ReturnType<typeof aTranscriptStartsAndFinishesATurn>>) {
  expect(within(log).queryByText('Working')).toBeNull();
}

export async function viewTheWorkingAvatarWithReducedMotion() {
  const working = view({
    status: 'working',
    messages: [{ role: 'user', content: 'Check travel alerts.' }],
  });
  const { container } = render(<Transcript view={working} avatarRef="image:9:rose" />);
  return { container };
}

export async function checkViewTheWorkingAvatarWithReducedMotion({
  container,
}: Awaited<ReturnType<typeof viewTheWorkingAvatarWithReducedMotion>>) {
  expect(container.querySelector('picture img')?.getAttribute('src')).toBe(
    '/avatars/working/9.gif',
  );
  expect(
    container
      .querySelector('source[media="(prefers-reduced-motion: reduce)"]')
      ?.getAttribute('srcset'),
  ).toBe('/avatars/9.webp');
  expect(within(document.body).queryByRole('button', { name: /avatar animation/i })).toBeNull();
}

export async function reloadHistory() {
  const screen = within(document.body);
  const current = view({
    status: 'failed',
    error: 'The provider is unavailable.',
    messages: [
      { role: 'user', content: 'Check travel alerts.' },
      { role: 'assistant', stopReason: 'error', errorMessage: 'Request timed out.' },
    ],
  });
  const loadOlder = mocks.fn(async () => {});
  const transcript = (
    <Transcript
      view={current}
      start={50}
      loadOlder={loadOlder}
      historyError="Could not load older messages."
    />
  );

  const { rerender } = renderUi(transcript);
  expect(within(screen.getByRole('log')).getByText('Request timed out.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Load older messages' }));
  expect(loadOlder).toHaveBeenCalledTimes(1);

  rerender(<Transcript view={current} start={50} loadOlder={loadOlder} loadingOlder />);

  return { screen, loadOlder };
}

export async function checkReloadHistory({
  screen,
  loadOlder,
}: Awaited<ReturnType<typeof reloadHistory>>) {
  const loading = screen.getByRole('button', { name: 'Loading older messages…' });
  expect(loading.hasAttribute('disabled')).toBe(true);
  expect(screen.getAllByRole('status').map((status) => status.textContent)).toContain(
    'Loading older messages…',
  );
  fireEvent.click(loading);
  expect(loadOlder).toHaveBeenCalledTimes(1);
}
