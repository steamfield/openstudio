/** Describes line curves, points and stroke styles available to the assistant. */
import type { JsonSchema, ToolSpecs } from '../json-schema';

const strokeWidth: JsonSchema = { type: 'number', minimum: 0.5, maximum: 8 };

/** Assistant tool specifications for line operations. */
export const linesToolSpecs: ToolSpecs = {
  'lines.setInterpolation': {
    description:
      'Draw smooth (monotone), straight (linear) or stepped (step) lines. Monotone restores the default curve.',
    input: {
      type: 'object',
      properties: { curve: { type: 'string', enum: ['monotone', 'linear', 'step'] } },
      required: ['curve'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ curve: 'step' }, { curve: 'monotone' }],
      rejected: [{ curve: true }, {}],
    },
  },
  'lines.setPoints': {
    description:
      'Show points at all observations, only at endpoints, or nowhere with none. Choosing none also clears series-specific point visibility.',
    input: {
      type: 'object',
      properties: { choice: { type: 'string', enum: ['none', 'all', 'endpoints'] } },
      required: ['choice'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ choice: 'none' }, { choice: 'endpoints' }],
      rejected: [{ choice: false }, {}],
    },
  },
  'lines.setSeriesStyle': {
    description:
      'Style one series with a solid, dashed or dotted line and/or a strokeWidth from 0.5 to 8 pixels. Supply at least one style field; series: targets the blank series.',
    input: {
      type: 'object',
      properties: {
        ref: {
          anyOf: [
            { type: 'string', pattern: '^series:' },
            {
              type: 'object',
              properties: { kind: { const: 'series' }, name: { type: 'string' } },
              required: ['kind', 'name'],
            },
          ],
        },
        lineStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
        strokeWidth,
      },
      required: ['ref'],
      anyOf: [
        {
          properties: { lineStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] } },
          required: ['lineStyle'],
        },
        { properties: { strokeWidth }, required: ['strokeWidth'] },
      ],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { ref: 'series:Acme', lineStyle: 'dashed' },
        { ref: { kind: 'series', name: '' }, strokeWidth: 0.5 },
        { ref: 'series:North:West', lineStyle: 'solid', strokeWidth: 8 },
      ],
      rejected: [
        { ref: 'series:Acme', lineStyle: false },
        { lineStyle: 'dotted' },
        { ref: 'series:Acme' },
        { ref: 'legend', strokeWidth: 2 },
        { ref: 'series:Acme', strokeWidth: 8.1 },
      ],
    },
  },
  'lines.setWidth': {
    description:
      'Set the chart’s line width from 0.5 to 8 pixels. Width is required and cannot be null.',
    input: {
      type: 'object',
      properties: { width: strokeWidth },
      required: ['width'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ width: 0.5 }, { width: 8 }],
      rejected: [{ width: '2' }, {}, { width: 0 }, { width: 8.1 }],
    },
  },
};
