import type {
  DecisionProviderInfo,
  DecisionRequest,
  DecisionResult,
  DecisionSettings,
} from '../../shared/decisions.ts';

export interface DecisionProvider {
  info: DecisionProviderInfo;
  choose(request: DecisionRequest, key: string, signal: AbortSignal): Promise<number>;
}

export interface Decisions {
  decide(request: DecisionRequest, signal?: AbortSignal): Promise<DecisionResult>;
}

export class DecisionError extends Error {
  constructor(
    readonly code: 'invalid' | 'unavailable' | 'cancelled' | 'timeout' | 'provider' | 'busy',
    message: string,
  ) {
    super(message);
  }
}

type Dependencies = {
  providers: Array<DecisionProvider>;
  getProvider(): string | null;
  setProvider(id: string | null): void;
  fetchSecret(name: string): string;
};

function validateRequest({ question, options }: DecisionRequest) {
  if (!question.trim() || question.length > 16000)
    throw new DecisionError('invalid', 'Provide a question of up to 16000 characters.');

  const labels = options.map((option) => option.trim());
  if (
    labels.length < 2 ||
    labels.length > 50 ||
    new Set(labels).size !== labels.length ||
    options.some((option) => !option.trim() || option.length > 500)
  )
    throw new DecisionError(
      'invalid',
      'Provide 2 to 50 distinct options of up to 500 characters each.',
    );
}

function credential(fetchSecret: Dependencies['fetchSecret'], info: DecisionProviderInfo) {
  try {
    const key = fetchSecret(info.keyName).trim();
    if (key) return key;
  } catch {
    // Do not expose native credential store errors.
  }
  throw new DecisionError(
    'unavailable',
    `Set the ${info.label} API key in Settings → Decisions and unlock the credential store.`,
  );
}

function checkedChoice(options: Array<string>, index: number): DecisionResult {
  if (!Number.isInteger(index) || index < 0 || index >= options.length)
    throw new Error('Invalid choice');
  return { choice: options[index] };
}

export function createDecisionService(deps: Dependencies): DecisionService {
  const providers = new Map(deps.providers.map((provider) => [provider.info.id, provider]));
  const shutdown = new AbortController();
  let active = 0;

  async function decide(request: DecisionRequest, client?: AbortSignal): Promise<DecisionResult> {
    const input = { question: request.question, options: [...request.options] };
    validateRequest(input);
    const provider = providers.get(deps.getProvider() ?? '');
    if (!provider)
      throw new DecisionError('unavailable', 'Select a provider in Settings → Decisions.');
    if (active >= 4) throw new DecisionError('busy', 'Too many active decision requests.');

    const timeout = AbortSignal.timeout(30000);
    const signal = AbortSignal.any([shutdown.signal, timeout, ...(client ? [client] : [])]);
    if (signal.aborted) throw new DecisionError('cancelled', 'Decision request cancelled.');
    const key = credential(deps.fetchSecret, provider.info);
    active++;
    try {
      const index = await provider.choose(input, key, signal);
      signal.throwIfAborted();
      return checkedChoice(input.options, index);
    } catch {
      if (timeout.aborted) throw new DecisionError('timeout', 'Decision request timed out.');
      if (signal.aborted) throw new DecisionError('cancelled', 'Decision request cancelled.');
      throw new DecisionError(
        'provider',
        'Decision failed. Check Settings → Decisions or try again.',
      );
    } finally {
      active--;
    }
  }

  return {
    decide,
    settings(): DecisionSettings {
      return {
        provider: deps.getProvider(),
        providers: deps.providers.map((provider) => provider.info),
      };
    },
    select(id: string | null) {
      if (id !== null && !providers.has(id))
        throw new DecisionError('invalid', 'Unsupported decision provider.');
      deps.setProvider(id);
    },
    close: () => shutdown.abort(),
  };
}

export interface DecisionService extends Decisions {
  settings(): DecisionSettings;
  select(id: string | null): void;
  close(): void;
}
