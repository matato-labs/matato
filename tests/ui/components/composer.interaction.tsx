import { fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { useState, type ComponentProps } from 'react';
import { Composer } from '../../../src/ui/components/composer.tsx';
import { view } from '../../support/ui/session.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mocks } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';

const controls: Omit<ComponentProps<typeof Composer>, 'view' | 'draft'> = {
  name: 'Travel planner',
  attachments: { files: [], setFiles: () => {} },
  pending: false,
  setDraft: () => {},
  appendTranscript: () => {},
  send: () => {},
  stop: () => {},
  abort: () => {},
  removeQueued: async () => true,
};

export async function editAndSubmitTheVariantComposer(variant: string) {
  const variants = {
    settled: 'settled',
    working: 'working',
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const status = variants[variant as keyof typeof variants];

  stubGlobal('CSS', { supports: () => false });
  const measuredHeights: Array<string> = [];
  mocks.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLTextAreaElement,
  ) {
    measuredHeights.push(this.style.height);
    return this.value.includes('\n') ? 120 : 44;
  });
  const send = mocks.fn();
  const stop = mocks.fn();
  function Editor() {
    const [draft, setDraft] = useState('');
    return (
      <Composer
        {...controls}
        view={view({ status })}
        draft={draft}
        setDraft={setDraft}
        stop={stop}
        send={() => {
          send(draft);
          setDraft('');
        }}
      />
    );
  }
  renderUi(<Editor />);
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  expect(input.rows).toBe(1);
  expect(input.style.height).toBe('44px');
  fireEvent.change(input, { target: { value: 'First line\nSecond line' } });
  expect(input.style.height).toBe('120px');
  fireEvent.change(input, { target: { value: '' } });
  expect(input.style.height).toBe('44px');

  fireEvent.change(input, { target: { value: '   ' } });
  if (status === 'working') {
    expect(within(document.body).queryByRole('button', { name: 'Queue follow-up' })).toBeNull();
  } else {
    const sendButton = within(document.body).getByRole<HTMLButtonElement>('button', {
      name: 'Send',
    });
    expect(sendButton.disabled).toBe(true);
    await user.click(sendButton);
  }
  expect(send).not.toHaveBeenCalled();
  expect(input.value).toBe('   ');

  fireEvent.change(input, { target: { value: 'First line\nSecond line' } });
  const submit = within(document.body).getByRole<HTMLButtonElement>('button', {
    name: status === 'working' ? 'Queue follow-up' : 'Send',
  });
  await user.click(submit);
  return { send, input, measuredHeights, status, user, stop, submit };
}

export async function checkEditAndSubmitTheVariantComposer({
  send,
  input,
  measuredHeights,
  status,
  user,
  stop,
  submit,
}: Awaited<ReturnType<typeof editAndSubmitTheVariantComposer>>) {
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith('First line\nSecond line');
  expect(input.value).toBe('');
  expect(input.style.height).toBe('44px');
  expect(measuredHeights.every((height) => height === 'auto')).toBe(true);
  if (status === 'working') {
    await user.click(within(document.body).getByRole('button', { name: 'Stop' }));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(within(document.body).queryByRole('button', { name: 'Queue follow-up' })).toBeNull();
  } else expect(submit.disabled).toBe(true);
}
