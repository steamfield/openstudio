import type { JsonSchema, ToolSpecs } from '../json-schema';

const text: JsonSchema = { type: 'string', minLength: 1 };
const flag: JsonSchema = { type: 'boolean' };
const time: JsonSchema = { type: 'integer', minimum: 0 };
const ease: JsonSchema = { type: 'string', enum: ['smooth', 'gentle'] };
const object = (properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const list = (items: JsonSchema): JsonSchema => ({ type: 'array', items });
const pair = (items: JsonSchema): JsonSchema => ({ ...list(items), minItems: 2, maxItems: 2 });
const value: JsonSchema = { anyOf: [text, { type: 'number' }, flag] };
const predicate = object({ field: text, equal: value }, ['field', 'equal']);
const filter = {
  anyOf: [
    predicate,
    object({ field: text, oneOf: { ...list(value), minItems: 1 } }, ['field', 'oneOf']),
  ],
};
const scale = (domain: JsonSchema, extra: Record<string, JsonSchema> = {}) =>
  object({ scale: object({ domain, ...extra }, ['domain']) }, ['scale']);
const view = object({
  transform: {
    ...list(object({ filter }, ['filter'])),
    minItems: 1,
    maxItems: 1,
    description: 'Filter on the color field after chart transforms.',
  },
  encoding: object({
    x: scale({ ...pair(text), description: 'Two ISO dates.' }),
    y: scale(
      {
        anyOf: [{ const: 'filtered' }, pair({ type: 'number' })],
        description: 'Use filtered to fit the selected series across all dates.',
      },
      { zero: flag, nice: flag },
    ),
  }),
  annotations: list(object({ ref: text, visible: flag }, ['ref'])),
});
const note = {
  anyOf: [
    object({ id: text, type: { const: 'range' }, x1: text, x2: text, label: text }, [
      'id',
      'type',
      'x1',
      'x2',
    ]),
    object(
      {
        id: text,
        type: { const: 'text' },
        text,
        point: object({ and: { ...list(predicate), minItems: 1 } }, ['and']),
      },
      ['id', 'type', 'text', 'point'],
    ),
    object({ id: text, type: { const: 'text' }, text, x: text, y: { type: 'number' } }, [
      'id',
      'type',
      'text',
      'x',
      'y',
    ]),
  ],
};
const sequence: JsonSchema = {
  anyOf: [
    { properties: { steps: { type: 'array', minItems: 1 } } },
    {
      properties: {
        intro: { type: 'object', properties: { durationMs: { type: 'integer', minimum: 1 } } },
      },
      required: ['intro'],
    },
  ],
  ...object(
    {
      version: { const: 1 },
      start: { type: 'string', enum: ['manual', 'visible'] },
      intro: object(
        { style: { type: 'string', enum: ['draw', 'fade', 'none'] }, durationMs: time, spec: view },
        ['style', 'durationMs'],
      ),
      annotations: list(note),
      steps: list(
        object({ id: text, name: text, atMs: time, durationMs: time, ease, spec: view }, [
          'id',
          'atMs',
          'durationMs',
          'spec',
        ]),
      ),
    },
    ['version', 'steps'],
  ),
};

export const sequenceToolSpecs: ToolSpecs = {
  'sequence.set': {
    description:
      'Create a timed sequence on a temporal line chart with a color series. Use absolute nonoverlapping milliseconds, repeat every desired override per step, use spec {} to restore the base and replace only with explicit approval.',
    input: object({ sequence, replace: flag }, ['sequence']),
    examples: {
      accepted: [
        { sequence: { version: 1, intro: { style: 'draw', durationMs: 1200 }, steps: [] } },
        {
          sequence: {
            version: 1,
            steps: [
              {
                id: 'focus',
                atMs: 3000,
                durationMs: 500,
                spec: { encoding: { y: { scale: { domain: 'filtered' } } } },
              },
            ],
          },
        },
      ],
      rejected: [{}, { sequence: { version: 2, steps: [] } }],
    },
  },
  'sequence.edit': {
    description:
      'Change one step by ID. Supply atMs, durationMs or ease. Later starts stay fixed unless moveFollowing shifts them by the change in end time.',
    input: {
      ...object({ stepId: text, atMs: time, durationMs: time, ease, moveFollowing: flag }, [
        'stepId',
      ]),
      anyOf: [
        { properties: { atMs: time }, required: ['atMs'] },
        { properties: { durationMs: time }, required: ['durationMs'] },
        { properties: { ease }, required: ['ease'] },
      ],
    },
    examples: {
      accepted: [
        { stepId: 'zoom', atMs: 7500 },
        { stepId: 'zoom', ease: 'gentle' },
      ],
      rejected: [{ stepId: 'zoom' }, { stepId: 'zoom', durationMs: -1 }],
    },
  },
  'sequence.remove': {
    description:
      'Remove the sequence and its temporary annotations. Keep the base chart unchanged.',
    input: object({}),
    examples: { accepted: [{}, {}], rejected: [null, { stepId: 'zoom' }] },
  },
};
