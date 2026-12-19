/** Schema lowering for the OpenAI and Anthropic providers, and frozen tool inputs. */
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import type { JsonSchema } from '@openstudio/core/assistant/json-schema';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { TOOL_SPECS } from '@openstudio/core/assistant/tool-specs/index';
import { assistantTools } from '@openstudio/core/assistant/tools';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { type LoweringTarget, lowerSchema, lowerTools } from './schema-lowering';
import { auxiliaryExamples, roots, tools } from './schema-lowering.test-support';

function freezeDeep(value: unknown): void {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
  for (const child of Object.values(value)) freezeDeep(child);
  Object.freeze(value);
}

describe('provider schema lowering', () => {
  it.each<LoweringTarget>(['openai', 'anthropic', 'gemini'])(
    '%s preserves the complete compute filter schema and one logical level',
    (target) => {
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
    },
  );

  it.each(['openai', 'anthropic'] as const)(
    '%s flattens root variants and accepts exposed examples',
    (target) => {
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
          return examples.map((example) => ({
            name: tool.name,
            example,
            valid: validate(example),
          }));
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
    },
  );

  it.each(['openai', 'anthropic'] as const)(
    '%s keeps each annotation draft shape and refuses incomplete notes',
    (target) => {
      const tool = lowerTools(tools(), target).tools.find(({ name }) => name === 'annotation_add');
      if (!tool) throw new Error('Missing annotation_add');
      const validate = new Ajv({ strict: false }).compile(tool.input);
      const drafts = [
        { kind: 'text', x: '8700', y: 'Central', text: '2,000 ahead of Valley' },
        { kind: 'text', axis: 'y', x: '8700', y: 'Central', text: 'Lead' },
        { kind: 'refline', axis: 'x', x: '8700', text: '' },
        { kind: 'refline', axis: 'y', x: '', y: '10', text: 'Target' },
        { kind: 'range', axis: 'x', start: '2020', end: '2024', text: '' },
        { kind: 'text', x: '8700', text: 'Lead' },
        { kind: 'text', x: '8700', y: 'Central', text: '  ' },
        { kind: 'text', axis: 'z', x: '8700', y: 'Central', text: 'Lead' },
        { kind: 'refline', y: '10', text: '' },
        { kind: 'refline', axis: 'x', y: '10', text: '' },
        { kind: 'range', start: '2020', end: '2024', text: '' },
      ];
      expect(drafts.map((draft) => [draft, validate({ draft })])).toEqual(
        drafts.map((draft, index) => [draft, index < 5]),
      );
    },
  );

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
