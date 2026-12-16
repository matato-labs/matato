import type { DecisionProvider } from '../../domain/decisions/index.ts';

type Completion = {
  choices?: Array<{ finish_reason: string; message: { content?: string; refusal?: string } }>;
};

export const openaiDecisions: DecisionProvider = {
  info: { id: 'openai', label: 'OpenAI', keyName: 'OPENAI_API_KEY', sharedWith: 'Voice' },

  async choose(request, key, signal) {
    const schema = {
      type: 'object',
      properties: { index: { type: 'integer', enum: request.options.map((_, index) => index) } },
      required: ['index'],
      additionalProperties: false,
    };
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        store: false,
        max_completion_tokens: 64,
        messages: [
          {
            role: 'system',
            content:
              'Answer the question by choosing the best option. Return its zero-based index.',
          },
          { role: 'user', content: JSON.stringify(request) },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'decision', strict: true, schema },
        },
      }),
    });

    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Decision request rejected');
    }

    const completion: Completion = await response.json();
    const result = completion.choices?.[0];
    if (result?.finish_reason !== 'stop' || result.message.refusal || !result.message.content)
      throw new Error('No decision returned');

    const answer: { index: number } = JSON.parse(result.message.content);
    return answer.index;
  },
};
