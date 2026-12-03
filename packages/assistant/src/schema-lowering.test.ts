import { CANDIDATE_TOOL } from '@openstudio/core/assistant/candidate';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import type { JsonSchema } from '@openstudio/core/assistant/json-schema';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { TOOL_SPECS } from '@openstudio/core/assistant/tool-specs/index';
import { assistantTools } from '@openstudio/core/assistant/tools';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { type LoweringTarget, lowerSchema, lowerTools } from './schema-lowering';

const roots = [
  'data_setColumnType',
  'sorting_setOrder',
  'labels_setFormat',
  'lines_setSeriesStyle',
  'table_setSort',
];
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
const tools = () => [
  ...assistantTools().map(({ name, description, input }) => ({ name, description, input })),
  COMPUTE_TOOL,
  SUGGEST_TOOL,
  CANDIDATE_TOOL,
];
const auxiliaryExamples: Record<string, readonly unknown[]> = {
  compute_rows: [{ transforms: [] }],
  suggest_text: [{ field: 'title', options: ['Annual revenue'] }],
  start_candidate: [{ title: 'Revenue by company', caption: 'Compares each company' }],
};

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

describe('provider schema lowering', () => {
  it.each<LoweringTarget>([
    'openai',
    'anthropic',
    'gemini',
  ])('%s preserves the complete compute filter schema and one logical level', (target) => {
    const lowered = lowerTools([COMPUTE_TOOL], target);
    expect(lowered.left).toEqual([]);
    const bound: JsonSchema = {
      anyOf: [
        { type: 'number' },
        { type: 'string', description: 'A valid ISO date or timestamp.' },
        {
          type: 'object',
          properties: {
            anchor: { type: 'string', enum: ['min', 'max'] },
            offset: { type: 'number' },
            unit: { type: 'string', enum: ['day', 'week', 'month', 'quarter', 'year'] },
          },
          required: ['anchor', 'offset', 'unit'],
        },
      ],
    };
    const nested: JsonSchema = {
      type: 'object',
      description:
        '{"field":"year","gte":1990} or {"and":[{"field":"year","gte":1990},{"field":"state","equal":"Texas"}]}. Put exactly one comparison in the key with field, or combine predicates with and, or, not. Ordered comparisons and range accept finite numbers, ISO dates, or { anchor: min|max, offset, unit: day|week|month|quarter|year }.',
      properties: {
        field: { type: 'string' },
        equal: { description: 'Value to match, including text, numbers, booleans or null.' },
        lt: bound,
        lte: bound,
        gt: bound,
        gte: bound,
        range: { type: 'array', items: bound, minItems: 2, maxItems: 2 },
        oneOf: { type: 'array', items: {} },
        valid: {
          type: 'boolean',
          description:
            'True keeps values other than null, missing or NaN; false keeps those values.',
        },
        and: { type: 'array', items: { type: 'object' } },
        or: { type: 'array', items: { type: 'object' } },
        not: { type: 'object' },
      },
    };
    expect(
      lowered.tools[0]?.input.properties?.transforms?.items?.[
        target === 'gemini' ? 'anyOf' : 'oneOf'
      ]?.[0]?.properties?.filter,
    ).toEqual({
      ...nested,
      properties: {
        ...nested.properties,
        and: { type: 'array', items: nested },
        or: { type: 'array', items: nested },
        not: nested,
      },
    });
  });

  it.each([
    'openai',
    'anthropic',
  ] as const)('%s flattens root variants and accepts exposed examples', (target) => {
    const original = assistantTools();
    const lowered = lowerTools(tools(), target);
    expect(lowered.left).toEqual([]);
    expect(lowered.tools.map((tool) => tool.name).sort()).toEqual(
      tools()
        .map((tool) => tool.name)
        .sort(),
    );
    const ajv = new Ajv({ strict: false });
    expect(
      lowered.tools.flatMap((tool) => {
        const source = original.find((item) => item.name === tool.name);
        const examples = source
          ? TOOL_SPECS[source.operation]?.examples.accepted
          : auxiliaryExamples[tool.name];
        if (!examples) throw new Error(`Missing examples for ${tool.name}`);
        const validate = ajv.compile(tool.input);
        return examples.map((example) => ({ name: tool.name, example, valid: validate(example) }));
      }),
    ).toEqual(
      lowered.tools.flatMap((tool) => {
        const source = original.find((item) => item.name === tool.name);
        const examples = source
          ? TOOL_SPECS[source.operation]?.examples.accepted
          : auxiliaryExamples[tool.name];
        if (!examples) throw new Error(`Missing examples for ${tool.name}`);
        return examples.map((example) => ({ name: tool.name, example, valid: true }));
      }),
    );
    for (const name of roots) {
      const tool = lowered.tools.find((item) => item.name === name);
      if (!tool) throw new Error(`Missing ${name}`);
      expect(tool.input).toEqual(expect.objectContaining({ type: 'object' }));
      expect(
        Object.keys(tool.input).filter((key) => ['oneOf', 'anyOf', 'allOf'].includes(key)),
      ).toEqual([]);
    }
    const sorting = lowered.tools.find((item) => item.name === 'sorting_setOrder');
    expect(sorting?.input).toEqual({
      type: 'object',
      description: expect.any(String),
      properties: {
        axis: { type: 'string', enum: ['x', 'y'] },
        by: { type: 'string', enum: ['data', 'value', 'name', 'manual'] },
        descending: { type: 'boolean' },
        order: { type: 'array', items: { type: 'string' } },
      },
      required: ['axis', 'by', 'descending'],
      additionalProperties: false,
    });
  });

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

  it('retains ordinary constraints for non-strict OpenAI and Anthropic', () => {
    const schema = {
      type: 'object',
      properties: { value: { type: 'string', pattern: '^a+$' } },
      required: ['value'],
      additionalProperties: false,
    } as const;
    expect(
      ['openai', 'anthropic'].map((target) =>
        lowerSchema(schema, target === 'openai' ? 'openai' : 'anthropic'),
      ),
    ).toEqual([
      { ok: true, schema },
      { ok: true, schema },
    ]);
  });
});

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
