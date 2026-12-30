/** Schema lowering to the Gemini JSON Schema subset: unsupported constraints, constants, variants and exclusive minimums. */
import { TOOL_SPECS } from '@openstudio/core/assistant/tool-specs/index';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { describe, expect, it } from 'vitest';
import { lowerSchema, lowerTools } from './schema-lowering';
import { auxiliaryExamples, roots, tools } from './schema-lowering.test-support';

const geminiLeft: string[] = [];

const allowed = new Set([
  'type',
  'description',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'enum',
  'anyOf',
  'minimum',
  'maximum',
  'pattern',
  'format',
  'title',
]);

function walkSchema(schema: unknown): string[] {
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema))
    return ['invalid schema'];
  const problems: string[] = [];
  for (const [key, value] of Object.entries(schema)) {
    if (!allowed.has(key)) problems.push(key);
    if (key === 'properties' && typeof value === 'object' && value !== null) {
      for (const child of Object.values(value)) problems.push(...walkSchema(child));
    }
    if (key === 'items' && typeof value === 'object' && value !== null)
      problems.push(...walkSchema(value));
    if ((key === 'anyOf' || key === 'prefixItems') && Array.isArray(value))
      for (const child of value) problems.push(...walkSchema(child));
    if (key === 'additionalProperties' && typeof value === 'object' && value !== null)
      problems.push(...walkSchema(value));
  }
  return problems;
}

function structurallyAccepts(schema: unknown, value: unknown): boolean {
  if (typeof schema !== 'object' || schema === null) return false;
  if ('type' in schema && Array.isArray(schema.type))
    return schema.type.some((type: unknown) => structurallyAccepts({ ...schema, type }, value));
  if (
    'enum' in schema &&
    Array.isArray(schema.enum) &&
    !schema.enum.some((item: unknown) => JSON.stringify(item) === JSON.stringify(value))
  )
    return false;
  if (
    'anyOf' in schema &&
    Array.isArray(schema.anyOf) &&
    !schema.anyOf.some((item: unknown) => structurallyAccepts(item, value))
  )
    return false;
  if ('type' in schema) {
    if (schema.type === 'null' && value !== null) return false;
    if (
      schema.type === 'object' &&
      (value === null || typeof value !== 'object' || Array.isArray(value))
    )
      return false;
    if (schema.type === 'array' && !Array.isArray(value)) return false;
    if (schema.type === 'string' && typeof value !== 'string') return false;
    if (schema.type === 'number' && typeof value !== 'number') return false;
    if (schema.type === 'integer' && (typeof value !== 'number' || !Number.isInteger(value)))
      return false;
    if (schema.type === 'boolean' && typeof value !== 'boolean') return false;
  }
  if (
    'required' in schema &&
    Array.isArray(schema.required) &&
    (typeof value !== 'object' ||
      value === null ||
      schema.required.some((key: unknown) => typeof key !== 'string' || !Object.hasOwn(value, key)))
  )
    return false;
  if (
    'properties' in schema &&
    typeof schema.properties === 'object' &&
    schema.properties !== null &&
    typeof value === 'object' &&
    value !== null
  )
    for (const [key, child] of Object.entries(schema.properties))
      if (key in value && !structurallyAccepts(child, Reflect.get(value, key))) return false;
  if (
    'items' in schema &&
    Array.isArray(value) &&
    !value.every((item) => structurallyAccepts(schema.items, item))
  )
    return false;
  return true;
}

describe('provider schema lowering', () => {
  it('lowers the Gemini JSON Schema subset or lists every unsupported tool', () => {
    const original = assistantTools();
    const lowered = lowerTools(tools(), 'gemini');
    expect(lowered.left.map(({ name }) => name).sort()).toEqual([...geminiLeft].sort());
    expect(lowered.left.map(({ reason }) => reason)).toEqual(
      geminiLeft.map(() => expect.stringMatching(/\S/)),
    );
    expect(lowered.tools.map(({ name }) => name).sort()).toEqual(
      tools()
        .map(({ name }) => name)
        .filter((name) => !geminiLeft.includes(name))
        .sort(),
    );
    expect(
      lowered.tools.flatMap(({ name, input }) => walkSchema(input).map((key) => ({ name, key }))),
    ).toEqual([]);
    for (const name of roots.filter((item) => !geminiLeft.includes(item))) {
      const tool = lowered.tools.find((item) => item.name === name);
      if (!tool) throw new Error(`Missing ${name}`);
      expect(tool.input).toEqual(expect.objectContaining({ type: 'object' }));
      expect(
        Object.keys(tool.input).filter((key) => ['oneOf', 'anyOf', 'allOf'].includes(key)),
      ).toEqual([]);
    }
    const examples = (name: string) => {
      const source = original.find((item) => item.name === name);
      const accepted = source
        ? TOOL_SPECS[source.operation]?.examples.accepted
        : auxiliaryExamples[name];
      if (!accepted) throw new Error(`Missing examples for ${name}`);
      return accepted;
    };
    expect(
      lowered.tools.flatMap((tool) =>
        examples(tool.name).map((example) => ({
          name: tool.name,
          example,
          valid: structurallyAccepts(tool.input, example),
        })),
      ),
    ).toEqual(
      tools()
        .filter((tool) => !geminiLeft.includes(tool.name))
        .flatMap((tool) =>
          examples(tool.name).map((example) => ({ name: tool.name, example, valid: true })),
        ),
    );
  });

  it('converts Gemini const and oneOf while preserving nullable type arrays', () => {
    const result = lowerSchema(
      {
        type: 'object',
        properties: {
          kind: { const: 'line' },
          bound: { type: ['number', 'null'] },
          choice: { oneOf: [{ type: 'string' }, { type: 'number' }] },
        },
        required: ['kind', 'bound', 'choice'],
      },
      'gemini',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);
    expect(result.schema).toEqual({
      type: 'object',
      properties: {
        kind: expect.objectContaining({ enum: ['line'] }),
        bound: { type: ['number', 'null'] },
        choice: { anyOf: [{ type: 'string' }, { type: 'number' }] },
      },
      required: ['kind', 'bound', 'choice'],
    });
    expect(walkSchema(result.schema)).toEqual([]);
  });

  it('refuses an undescribed Gemini exclusive minimum', () => {
    const result = lowerSchema({ type: 'number', exclusiveMinimum: 0 }, 'gemini');
    expect(result).toEqual({ ok: false, reason: expect.stringMatching(/\S/) });
  });

  it('drops an exclusive minimum described in words for Gemini', () => {
    expect(
      lowerSchema({ type: 'number', exclusiveMinimum: 0, description: 'Greater than 0' }, 'gemini'),
    ).toEqual({ ok: true, schema: { type: 'number', description: 'Greater than 0' } });
  });
});

it('keeps the text, line and range shapes of an annotation draft for Gemini', () => {
  const tool = lowerTools(tools(), 'gemini').tools.find(({ name }) => name === 'annotation_add');
  const anchor = { type: 'string' };
  const line = (axis: 'x' | 'y') => ({
    properties: {
      kind: { type: 'string', enum: ['refline'] },
      axis: { type: 'string', enum: [axis] },
      x: anchor,
      y: anchor,
      text: anchor,
    },
    required: ['kind', 'axis', axis, 'text'],
    additionalProperties: false,
  });
  expect(tool?.input.properties?.draft).toEqual({
    type: 'object',
    anyOf: [
      {
        properties: {
          kind: { type: 'string', enum: ['text'] },
          x: anchor,
          y: anchor,
          text: { type: 'string', pattern: '^\\s*\\S[\\s\\S]*$' },
          axis: { type: 'string', enum: ['x', 'y'] },
        },
        required: ['kind', 'x', 'y', 'text'],
        additionalProperties: false,
      },
      line('x'),
      line('y'),
      {
        properties: {
          kind: { type: 'string', enum: ['range'] },
          axis: { type: 'string', enum: ['x', 'y'] },
          start: anchor,
          end: anchor,
          fillPattern: {
            type: 'string',
            enum: ['none', 'hatch'],
            description: 'For ranges only. Use hatch for diagonal stripes or none for a flat tint.',
          },
          text: anchor,
          x: anchor,
          y: anchor,
        },
        required: ['kind', 'axis', 'start', 'end', 'text'],
        additionalProperties: false,
      },
    ],
  });
});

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
