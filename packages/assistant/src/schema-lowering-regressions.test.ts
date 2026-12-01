import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { assistantTools } from '@openstudio/core/assistant/tools';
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

it('lists a root with both combinators as unsupported', () => {
  const input = {
    type: 'object' as const,
    oneOf: [{ type: 'object' as const }],
    anyOf: [{ type: 'object' as const }],
  };
  expect(lowerSchema(input, 'openai')).toEqual({
    ok: false,
    reason: 'root has both oneOf and anyOf',
  });
  expect(lowerTools([{ name: 'mixed', description: 'Mixed', input }], 'gemini')).toEqual({
    tools: [],
    left: [{ name: 'mixed', reason: 'root has both oneOf and anyOf' }],
  });
});

it('flattens variant properties and shared requirements with a concise description', () => {
  const input = {
    type: 'object' as const,
    description: 'Choose a mode.',
    properties: { mode: { type: 'string' as const }, shared: { type: 'string' as const } },
    required: ['mode'],
    oneOf: [
      {
        properties: {
          mode: { const: 'a' },
          shared: { type: 'string' as const },
          value: { type: 'number' as const },
        },
        required: ['shared', 'value'],
      },
      {
        properties: {
          mode: { const: 'b' },
          shared: { type: 'string' as const },
          value: { type: 'string' as const },
        },
        required: ['shared'],
      },
      {
        properties: {
          mode: { const: 'c' },
          shared: { type: 'string' as const },
          value: { type: 'number' as const },
        },
        required: ['shared'],
      },
    ],
  };
  expect(lowerSchema(input, 'openai')).toEqual({
    ok: true,
    schema: {
      type: 'object',
      description:
        'Choose a mode. Variants: [{"required":["shared","value"],"properties":{"mode":{"const":"a"},"value":{"type":"number"}}},{"required":["shared"],"properties":{"mode":{"const":"b"},"value":{"type":"string"}}},{"required":["shared"],"properties":{"mode":{"const":"c"},"value":{"type":"number"}}}]',
      properties: {
        mode: { type: 'string' },
        shared: { type: 'string' },
        value: { anyOf: [{ type: 'number' }, { type: 'string' }] },
      },
      required: ['mode', 'shared'],
    },
  });
});

it('adds Gemini types for primitive constants while respecting an explicit type', () => {
  expect(
    lowerSchema(
      {
        type: 'object',
        properties: {
          text: { const: 'x' },
          number: { const: 2 },
          boolean: { const: false },
          nil: { const: null },
          integer: { type: 'integer', const: 2 },
        },
      },
      'gemini',
    ),
  ).toEqual({
    ok: true,
    schema: {
      type: 'object',
      properties: {
        text: { type: 'string', enum: ['x'] },
        number: { type: 'number', enum: [2] },
        boolean: { type: 'boolean', enum: [false] },
        nil: { type: 'null', enum: [null] },
        integer: { type: 'integer', enum: [2] },
      },
    },
  });
});

it('reports the path to an unsupported nested constraint', () => {
  expect(
    lowerSchema(
      {
        type: 'object',
        properties: {
          values: {
            type: 'array',
            items: { anyOf: [{ type: 'string' }, { type: 'number', exclusiveMinimum: 0 }] },
          },
        },
      },
      'gemini',
    ),
  ).toEqual({
    ok: false,
    reason: 'properties.values: items: anyOf[1]: exclusiveMinimum needs a description',
  });
});

function freezeDeep(value: unknown): void {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
  for (const child of Object.values(value)) freezeDeep(child);
  Object.freeze(value);
}

it('lowers frozen real tools without sharing their arrays', () => {
  const tools = structuredClone([...assistantTools(), COMPUTE_TOOL, SUGGEST_TOOL]);
  freezeDeep(tools);
  for (const target of ['openai', 'anthropic', 'gemini'] as const) {
    const lowered = lowerTools(tools, target);
    expect(lowered.left).toEqual([]);
    expect(lowered.tools.map(({ name }) => name)).toEqual(tools.map(({ name }) => name));
    const schema = lowered.tools.find(({ name }) => name === 'suggest_text')?.input;
    expect(schema?.required).toEqual(['field', 'options']);
    expect(Object.isFrozen(schema?.required)).toBe(false);
  }
});
