import { fireEvent, within } from '@testing-library/react';
import { expect } from 'expect';
import { CopyButton } from '../../../src/ui/components/common.tsx';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mocks } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';

export async function copyASecretWithClipboardAccessVariant(variant: string) {
  const variants = {
    available: ['available', undefined],
    missing: ['missing', 'Copy webhook secret'],
    denied: ['denied', 'Copy endpoint for Travel alerts'],
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const [availability, label] = variants[variant as keyof typeof variants];

  const clipboard = { text: '' };
  const writeText = mocks.fn(async (text: string) => {
    if (availability === 'denied') throw new Error('Permission denied');
    clipboard.text = text;
  });
  stubGlobal('navigator', {
    clipboard: availability === 'missing' ? undefined : { writeText },
  });
  const input = document.createElement('input');
  document.body.append(input);
  input.focus();
  const execCommand = mocks.fn(() => {
    const field = document.querySelector('textarea')!;
    clipboard.text = field.value.slice(field.selectionStart, field.selectionEnd);
    return true;
  });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
  return { label, clipboard, availability, input };
}

export async function checkCopyASecretWithClipboardAccessVariant({
  label,
  clipboard,
  availability,
  input,
}: Awaited<ReturnType<typeof copyASecretWithClipboardAccessVariant>>) {
  try {
    renderUi(<CopyButton text="A useful reply" label={label} />);
    const button = within(document.body).getByRole('button', { name: label ?? 'Copy message' });
    expect(button.textContent).toBe('');
    fireEvent.click(button);
    expect(await within(document.body).findByText('Copied')).toBeTruthy();
    expect(button.textContent).toBe('');
    expect(within(document.body).getByRole('button', { name: label ?? 'Copy message' })).toBe(
      button,
    );
    expect(clipboard.text).toBe('A useful reply');
    if (availability !== 'available') {
      expect(document.activeElement).toBe(input);
      expect(document.querySelector('textarea')).toBeNull();
    }
  } finally {
    input.remove();
    Reflect.deleteProperty(document, 'execCommand');
  }
}

export async function theLocalClipboardFallbackFails() {
  stubGlobal('navigator', { clipboard: undefined });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: () => false,
  });
}

export async function checkTheLocalClipboardFallbackFails() {
  try {
    renderUi(<CopyButton text="A useful reply" />);
    fireEvent.click(within(document.body).getByRole('button', { name: 'Copy message' }));
    expect(await within(document.body).findByText(/Could not copy/)).toBeTruthy();
    expect(document.querySelector('textarea')).toBeNull();
  } finally {
    Reflect.deleteProperty(document, 'execCommand');
  }
}
