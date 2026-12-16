import { api } from '../api.ts';
import { Feedback, Field, Loading, useAction, useResource } from '../components/common.tsx';
import { ProviderKey, ProviderRetry } from './providerKey.tsx';
import { SettingsLayout } from './settings.tsx';

export function DecisionSettingsScreen() {
  const settings = useResource(api.decisionSettings);
  const action = useAction();
  const data = settings.value;
  const selected = data?.providers.find((provider) => provider.id === data.provider);

  async function select(id: string) {
    if (await action.run(() => api.selectDecisionProvider(id || null))) settings.reload();
  }

  return (
    <SettingsLayout section="decisions">
      <section id="settings-decisions">
        <h2 className="mb-3 text-xl font-semibold">Decisions</h2>
        <Feedback error={settings.error || action.error} />
        {settings.error && <ProviderRetry reload={settings.reload} />}
        {!data && settings.loading && <Loading label="Loading providers…" />}
        {data && (
          <div className="flex flex-col gap-5">
            <Field label="Decision provider">
              <select
                value={data.provider ?? ''}
                disabled={action.pending || settings.loading}
                onChange={(event) => void select(event.target.value)}
              >
                <option value="">Off</option>
                {data.providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.label}
                  </option>
                ))}
              </select>
            </Field>
            {selected && <ProviderKey key={selected.id} {...selected} />}
          </div>
        )}
      </section>
    </SettingsLayout>
  );
}
