/** Describes adding, editing and removing notes by stable annotation id. */
import { type JsonSchema, NOT_BLANK, type ToolSpecs } from '../json-schema';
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
const axis: JsonSchema = { type: 'string', enum: ['x', 'y'] };
const textDraft: JsonSchema = {
  properties: {
    kind: { const: 'text' },
    x: text,
    y: text,
    text: { type: 'string', pattern: NOT_BLANK },
    axis,
  },
  required: ['kind', 'x', 'y', 'text'],
  additionalProperties: false,
};
/** A line reads only the anchor its axis names; the other anchor is accepted and unused. */
function lineDraft(on: 'x' | 'y'): JsonSchema {
  return {
    properties: { kind: { const: 'refline' }, axis: { const: on }, x: text, y: text, text },
    required: ['kind', 'axis', on, 'text'],
    additionalProperties: false,
  };
}
const fillPattern: JsonSchema = {
  type: 'string',
  enum: ['none', 'hatch'],
  description: 'For ranges only. Use hatch for diagonal stripes or none for a flat tint.',
};
const rangeDraft: JsonSchema = {
  properties: {
    kind: { const: 'range' },
    axis,
    start: text,
    end: text,
    text,
    fillPattern,
    x: text,
    y: text,
  },
  required: ['kind', 'axis', 'start', 'end', 'text'],
  additionalProperties: false,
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
      'On phones, show keeps the note on the chart, notes lets a text note move below, and hide omits it.',
  },
  color: {
    anyOf: [hexColor, { const: '' }],
    description:
      'A hex color for the band of a range, the rule of a line or the text of a note; empty returns to the theme color. Pick from the chart palette to fit the theme.',
  },
  fillPattern,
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
      'Add a note to a chart only. kind text needs x, y (category names on category axes) and nonblank text, and ignores an optional x or y axis. kind refline needs axis and the anchor it names (x or y) and draws a line there. kind range needs axis, start and end. refline and range need a number or date axis, with dates as ISO text, and empty text leaves them unlabeled.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        draft: {
          type: 'object',
          oneOf: [textDraft, lineDraft('x'), lineDraft('y'), rangeDraft],
        },
      },
      required: ['draft'],
    },
    examples: {
      accepted: [
        { draft: { kind: 'text', x: '2024', y: '10', text: 'Peak' } },
        { draft: { kind: 'text', x: '8700', y: 'Central', text: '2,000 ahead of Valley' } },
        { draft: { kind: 'text', axis: 'x', x: '2024', y: '10', text: 'Peak' } },
        { draft: { kind: 'refline', axis: 'x', x: '2021-03-01', text: 'Launch' } },
        { draft: { kind: 'refline', axis: 'y', x: '', y: '10', text: '' } },
        {
          draft: {
            kind: 'range',
            axis: 'x',
            start: '2020',
            end: '2024',
            text: '',
            fillPattern: 'hatch',
          },
        },
        { draft: { kind: 'range', axis: 'x', x: '', y: '', text: '', start: '2020', end: '2024' } },
      ],
      rejected: [
        { draft: 'Peak' },
        {},
        { draft: { kind: 'text', x: '8700', text: 'Lead' } },
        { draft: { kind: 'text', axis: 'z', x: '8700', y: 'Central', text: 'Lead' } },
        { draft: { kind: 'refline', y: '10', text: '' } },
        { draft: { kind: 'refline', axis: 'x', y: '10', text: '' } },
        { draft: { kind: 'range', start: '2020', end: '2024', text: '' } },
      ],
      parseAccepts: [
        { draft: { kind: 'refline', axis: 'y', x: '', y: '10', text: '', start: 'ignored' } },
        { draft: { kind: 'text', x: '8700', y: 'Central', text: '  ' } },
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
      'Edit a note by annotation:id ref or its object form with at least one change, using string anchors in axis data units (dates as ISO text) and empty text or label to clear prose. Text and connector apply to text notes, label to lines and ranges, x and y to text notes or vertical and horizontal lines respectively, x1/x2 to x-ranges and y1/y2 to y-ranges; phone chooses show, notes below the chart (text only), or hide. Color styles any note. Opacity and fillPattern style a range.',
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
        {
          ref: 'annotation:recession',
          changes: { color: '#3d6fe0', opacity: 0.12, fillPattern: 'hatch' },
        },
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
