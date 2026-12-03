/** Describes adding, editing and removing notes by stable annotation id. */
import type { JsonSchema, ToolSpecs } from '../json-schema';
import { hexColor } from './colors';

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
  connector: {
    type: 'boolean',
    description: 'For text notes only: true draws a connector, false removes it.',
  },
  phone: {
    type: 'string',
    enum: ['show', 'notes', 'hide'],
    description:
      'On phones, show keeps the note on the chart, notes lets it move below, and hide omits it.',
  },
  color: {
    anyOf: [hexColor, { const: '' }],
    description:
      'A hex color for the band of a range, the rule of a line or the text of a note; empty returns to the theme color. Pick from the chart palette to fit the theme.',
  },
  opacity: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    description:
      'For ranges only, from 0 to 1. A range is a faint band by default, so keep it low (about 0.1 to 0.2).',
  },
};

/** Assistant tool specifications for annotation operations. */
export const annotationToolSpecs: ToolSpecs = {
  'annotation.add': {
    description:
      'Add a note to a chart only: text reads x and y (category names on category axes), ignores axis and needs nonblank text; refline reads only x or y named by axis, and range reads start and end on axis; refline and range need a number or date axis, with dates as ISO text. Draft shapes all require kind, axis, x, y and text even for unused anchors; kind range additionally requires start and end, while text and refline omit them; empty text leaves a line or range unlabeled.',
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
      'Edit a note by annotation:id ref or its object form with at least one change, using string anchors in axis data units (dates as ISO text) and empty text or label to clear prose. Text and connector apply to text notes, label to lines and ranges, x and y to text notes or vertical and horizontal lines respectively, x1/x2 to x-ranges and y1/y2 to y-ranges; phone chooses show, notes below the chart, or hide; color styles any note and opacity a range.',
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
        { ref: 'annotation:recession', changes: { color: '#3d6fe0', opacity: 0.12 } },
      ],
      rejected: [
        { ref: 'annotation:note-1', changes: 'Peak' },
        { ref: 'annotation:note-1' },
        { ref: 'annotation:note-1', changes: { color: 'blue' } },
        { ref: 'annotation:note-1', changes: { opacity: 2 } },
      ],
    },
  },
};
