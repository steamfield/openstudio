/** Describes adding, editing and removing notes by stable annotation id. */
import type { JsonSchema, ToolSpecs } from '../json-schema';

const text: JsonSchema = { type: 'string' };
const annotationRef: JsonSchema = {
  anyOf: [
    { type: 'string', pattern: '^annotation:[\\s\\S]+$' },
    {
      type: 'object',
      additionalProperties: false,
      properties: { kind: { const: 'annotation' }, id: { type: 'string', minLength: 1 } },
      required: ['kind', 'id'],
    },
  ],
};
const draftFields: Readonly<Record<string, JsonSchema>> = {
  kind: { type: 'string', enum: ['text', 'range', 'refline'] },
  axis: { type: 'string', enum: ['x', 'y'] },
  x: text,
  y: text,
  text,
};
const changeFields: Readonly<Record<string, JsonSchema>> = {
  text,
  label: text,
  x: text,
  y: text,
  x1: text,
  x2: text,
  y1: text,
  y2: text,
  connector: { type: 'boolean' },
  phone: { type: 'string', enum: ['show', 'notes', 'hide'] },
};

/** Assistant tool specifications for annotation operations. */
export const annotationToolSpecs: ToolSpecs = {
  'annotation.add': {
    description:
      'Add a text note, reference line or range with anchors written in axis data units as strings (dates as date text). Every draft needs kind, axis, x, y and text even for unused anchors; ranges also need start and end, while empty text leaves a line or range unlabeled.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        draft: {
          type: 'object',
          oneOf: [
            {
              properties: { ...draftFields, kind: { type: 'string', enum: ['text', 'refline'] } },
              required: ['kind', 'axis', 'x', 'y', 'text'],
              additionalProperties: false,
            },
            {
              properties: { ...draftFields, kind: { const: 'range' }, start: text, end: text },
              required: ['kind', 'axis', 'x', 'y', 'text', 'start', 'end'],
              additionalProperties: false,
            },
          ],
        },
      },
      required: ['draft'],
    },
    examples: {
      accepted: [
        { draft: { kind: 'text', axis: 'x', x: '2024', y: '10', text: 'Peak' } },
        { draft: { kind: 'range', axis: 'x', x: '', y: '', text: '', start: '2020', end: '2024' } },
      ],
      rejected: [{ draft: 'Peak' }, {}],
      parseAccepts: [
        { draft: { kind: 'refline', axis: 'y', x: '', y: '10', text: '', start: 'ignored' } },
      ],
    },
  },
  'annotation.remove': {
    description:
      'Remove the note with the stable annotation:id ref or its object form. The id must identify exactly one note.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { ref: annotationRef },
      required: ['ref'],
    },
    examples: {
      accepted: [{ ref: 'annotation:note-1' }, { ref: { kind: 'annotation', id: 'note-2' } }],
      rejected: [{ ref: 1 }, {}],
    },
  },
  'annotation.update': {
    description:
      'Edit a note by annotation:id ref or its object form with at least one change, using string anchors in axis data units and empty text or label to clear prose. Text and connector apply to text notes, label to lines and ranges, paired endpoints to ranges, and phone chooses show, notes below the chart, or hide.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ref: annotationRef,
        changes: {
          type: 'object',
          additionalProperties: false,
          properties: changeFields,
          anyOf: Object.keys(changeFields).map((field) => ({
            properties: { [field]: changeFields[field] },
            required: [field],
          })),
        },
      },
      required: ['ref', 'changes'],
    },
    examples: {
      accepted: [
        { ref: 'annotation:note-1', changes: { text: 'Peak', x: '2024', connector: false } },
        { ref: { kind: 'annotation', id: 'note-2' }, changes: { phone: 'hide' } },
      ],
      rejected: [{ ref: 'annotation:note-1', changes: 'Peak' }, { ref: 'annotation:note-1' }],
    },
  },
};
