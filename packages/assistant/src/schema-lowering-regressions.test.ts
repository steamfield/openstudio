import { expect, it } from 'vitest';
import { lowerSchema, lowerTools } from './schema-lowering';

it('keeps a Gemini pattern even when it has no description', () => {
  expect(lowerSchema({ type: 'string', pattern: '^series:' }, 'gemini')).toEqual({
    ok: true,
    schema: { type: 'string', pattern: '^series:' },
  });
});

it('lists every tool with an unsupported undescribed constraint', () => {
  const unsupported = { type: 'number' as const, multipleOf: 2 };
  const described = { ...unsupported, description: 'An even number' };
  expect(
    lowerTools(
      [
        { name: 'first', description: 'First', input: unsupported },
        { name: 'kept', description: 'Kept', input: described },
        { name: 'last', description: 'Last', input: unsupported },
      ],
      'gemini',
    ),
  ).toEqual({
    tools: [
      {
        name: 'kept',
        description: 'Kept',
        input: { type: 'number', description: 'An even number' },
      },
    ],
    left: [
      { name: 'first', reason: 'multipleOf needs a description' },
      { name: 'last', reason: 'multipleOf needs a description' },
    ],
  });
});
