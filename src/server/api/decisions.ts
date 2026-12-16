import type { DecisionService } from '../../domain/decisions/index.ts';
import type { DecisionRequest } from '../../shared/decisions.ts';
import type { HttpApp } from '../httpLifecycle.ts';
import { noStore, validate } from './input.ts';
import { nullableText, object, text } from './schema.ts';

export function registerDecisions(app: HttpApp, decisions: DecisionService) {
  const query = object({});
  app.get('/api/decisions/settings', noStore, validate({ query }), (c) =>
    c.json(decisions.settings()),
  );

  app.put(
    '/api/decisions/settings',
    noStore,
    validate<{ provider: string | null }>({
      query,
      body: object({ provider: nullableText }, ['provider']),
    }),
    (c) => {
      decisions.select(c.req.valid('json').provider);
      return c.body(null, 204);
    },
  );

  app.post(
    '/api/decisions',
    noStore,
    validate<DecisionRequest>(
      {
        query,
        body: object({ question: text, options: { type: 'array', items: text, maxItems: 50 } }, [
          'question',
          'options',
        ]),
      },
      { limit: 256 * 1024 },
    ),
    async (c) => c.json(await decisions.decide(c.req.valid('json'), c.req.raw.signal)),
  );
}
