/**
 * Describes the size-specific layout calls: a note's offset or the legend's position on one
 * social size, and resetting those choices. Every call names its size explicitly; nothing is
 * inferred from an open editor.
 */
import { SOCIAL_TARGETS, type SocialTarget } from '../../social-sizes';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SIDE: JsonSchema = { type: 'integer', minimum: 320, maximum: 2400 };
const LEGEND_POSITIONS = ['auto', 'top', 'top-left', 'right', 'bottom', 'bottom-right', 'inline'];

function builtInTarget(target: SocialTarget): JsonSchema {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: { const: target.id },
      name: { const: target.name },
      width: { const: target.width },
      height: { const: target.height },
      recipe: { const: target.recipe },
    },
    required: ['id', 'name', 'width', 'height', 'recipe'],
  };
}

const customTarget: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', pattern: `^custom:${UUID}$` },
    name: { type: 'string', minLength: 1, maxLength: 48, pattern: '^\\S+( \\S+)*$' },
    width: SIDE,
    height: SIDE,
    recipe: { const: 'custom-v1' },
  },
  required: ['id', 'name', 'width', 'height', 'recipe'],
};

const builtInList = SOCIAL_TARGETS.map((target) => JSON.stringify(target)).join(', ');

const target: JsonSchema = {
  description: `The social size, as its complete definition. Copy a size read_chart lists for this chart, or a built-in: ${builtInList}.`,
  oneOf: [...SOCIAL_TARGETS.map(builtInTarget), customTarget],
};

const targetId: JsonSchema = {
  type: 'string',
  description: 'The ID of a size read_chart lists as adjusted for this chart.',
  pattern: `^(builtin:[a-z0-9-]+|custom:${UUID})$`,
};

const annotationId: JsonSchema = {
  type: 'string',
  minLength: 1,
  description: 'The ID of a text note in the chart settings.',
};

const portrait = SOCIAL_TARGETS[0];
const linkedin = SOCIAL_TARGETS[3];
const custom = {
  id: 'custom:0f8fad5b-d9cb-469f-a165-70867728950e',
  name: 'Newsletter banner',
  width: 1600,
  height: 900,
  recipe: 'custom-v1',
};

/** Assistant tool specifications for size-specific social layout operations. */
export const socialToolSpecs: ToolSpecs = {
  'social.setNoteOffset': {
    description:
      'Move one text note on one social size only, leaving the shared chart and other sizes alone. dx and dy are logical pixels from where the chart would place the label; 0, 0 pins it there.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        target,
        annotationId,
        dx: { type: 'number' },
        dy: { type: 'number' },
      },
      required: ['target', 'annotationId', 'dx', 'dy'],
    },
    examples: {
      accepted: [
        { target: portrait, annotationId: 'peak', dx: 8, dy: -16 },
        { target: custom, annotationId: 'peak', dx: 0, dy: 0 },
      ],
      rejected: [
        { target: portrait, annotationId: 'peak', dx: '8', dy: -16 },
        { target: { ...portrait, width: 1081 }, annotationId: 'peak', dx: 8, dy: -16 },
        { target: { ...portrait, extra: true }, annotationId: 'peak', dx: 8, dy: -16 },
        { target: portrait.id, annotationId: 'peak', dx: 8, dy: -16 },
        { target: portrait, dx: 8, dy: -16 },
      ],
    },
  },
  'social.setLegendPosition': {
    description:
      'Place the legend on one social size only, leaving the shared chart and other sizes alone. auto removes any position on that size so the chart chooses; reset with social.reset to follow the shared chart again.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { target, position: { type: 'string', enum: LEGEND_POSITIONS } },
      required: ['target', 'position'],
    },
    examples: {
      accepted: [
        { target: linkedin, position: 'bottom' },
        { target: custom, position: 'auto' },
      ],
      rejected: [
        { target: linkedin, position: 'left' },
        { target: linkedin },
        { target: { ...linkedin, recipe: 'linkedin-landscape-v2' }, position: 'top' },
      ],
    },
  },
  'social.reset': {
    description:
      'Clear size-specific choices on one social size so it follows the shared chart again: one note (field note with annotationId), the legend (field legend) or everything (field all).',
    input: {
      type: 'object',
      oneOf: [
        {
          type: 'object',
          additionalProperties: false,
          properties: { targetId, field: { const: 'note' }, annotationId },
          required: ['targetId', 'field', 'annotationId'],
        },
        {
          type: 'object',
          additionalProperties: false,
          properties: { targetId, field: { enum: ['legend', 'all'] } },
          required: ['targetId', 'field'],
        },
      ],
    },
    examples: {
      accepted: [
        { targetId: portrait.id, field: 'note', annotationId: 'peak' },
        { targetId: custom.id, field: 'legend' },
        { targetId: portrait.id, field: 'all' },
      ],
      rejected: [
        { targetId: portrait.id, field: 'note' },
        { targetId: portrait.id, field: 'legend', annotationId: 'peak' },
        { targetId: portrait.id, field: 'theme' },
        { field: 'all' },
      ],
      // The operation refuses an ID no saved size has when it runs, not while parsing.
      parseAccepts: [{ targetId: 'instagram-portrait', field: 'all' }],
    },
  },
};
