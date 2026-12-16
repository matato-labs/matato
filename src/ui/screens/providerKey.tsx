import { useState, type FormEvent } from 'react';
import { RotateCw } from 'lucide-react';

import { api } from '../api.ts';
import type { Secret } from '../apiTypes.ts';
import { Action } from '../components/actions.tsx';
import { Feedback, Field, Loading, useResource } from '../components/common.tsx';
import { useUnsavedFormWarning } from '../hooks/useFormDraft.ts';
import { secretInput, SecretSaveActions, useSecretSave } from './secretForm.tsx';
import { SecretStorageNotice } from './settings.tsx';

export function ProviderRetry({ reload, label = 'Retry' }: { reload: () => void; label?: string }) {
  return <Action label={label} icon={RotateCw} onClick={reload} />;
}

type KeyProps = { label: string; keyName: string; sharedWith?: string };

export function ProviderKey({ label, keyName, sharedWith }: KeyProps) {
  const secrets = useResource(api.secrets);
  const metadata = secrets.value;

  return (
    <div className="space-y-3">
      <Feedback error={secrets.error} />
      {secrets.error && <ProviderRetry label="Retry API key" reload={secrets.reload} />}
      {!metadata && !secrets.error && <Loading label="Checking API key…" />}
      <SecretStorageNotice configured={metadata?.configured} />
      {metadata?.configured && (
        <KeyForm
          label={label}
          sharedWith={sharedWith}
          keyName={keyName}
          secrets={metadata.secrets}
          unavailable={secrets.loading || !!secrets.error}
          reload={secrets.reload}
        />
      )}
    </div>
  );
}

function KeyForm({
  sharedWith,
  label,
  keyName,
  secrets,
  unavailable,
  reload,
}: KeyProps & {
  secrets: Array<Secret>;
  unavailable: boolean;
  reload: () => void;
}) {
  const [hasValue, setHasValue] = useState(false);
  useUnsavedFormWarning(hasValue);
  const action = useSecretSave(
    keyName,
    secrets,
    reload,
    `Could not save ${keyName}. Check the server’s credential store and try again.`,
  );
  const verb = action.configured ? 'Replace' : 'Save';
  const [buttonLabel, accessibleLabel] = action.confirming
    ? ['Confirm replacement', `Confirm ${label} key replacement`]
    : [`${verb} key`, `${verb} ${label} key`];

  async function submitKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = new FormData(form).get(keyName);
    if (unavailable || typeof value !== 'string' || !value.trim()) return;
    if (await action.save(value, `${label} key saved`)) {
      form.reset();
      setHasValue(false);
    }
  }

  return (
    <form className="flex flex-col items-start gap-3" autoComplete="off" onSubmit={submitKey}>
      <div className="w-full">
        <Field label={`${label} API key`}>
          <input
            {...secretInput}
            placeholder={action.configured ? '••••••••' : undefined}
            name={keyName}
            id={`provider-${keyName}`}
            disabled={action.pending}
            onChange={(event) => {
              setHasValue(!!event.target.value.trim());
              action.cancel();
            }}
          />
        </Field>
      </div>
      {action.confirming && (
        <p className="text-sm" role="status">
          Replace {keyName}? The saved value will be lost.
          {sharedWith && ` This also changes the key for ${sharedWith}.`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <SecretSaveActions
          action={action}
          label={buttonLabel}
          aria-label={accessibleLabel}
          disabled={!hasValue || unavailable}
        />
      </div>
      <Feedback error={action.error} notice={action.notice} />
    </form>
  );
}
