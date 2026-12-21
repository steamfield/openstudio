/** Parses changes to one stable annotation reference. */
import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { type StudioProject, updateSpec } from '../project';
import {
  anchorOf,
  checkRangeOrder,
  findNote,
  noteLabel,
  readAnnotationRef,
  readRangePattern,
  requireChart,
} from './annotation-input';
import {
  callInput,
  defineOperation,
  type FieldPath,
  nameOf,
  type RefInput,
  readBoolean,
  readNumber,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from './define';
import { normalizedHex } from './refine-color-input';
import { type AnyOperationDef, OperationInputError } from './types';

const STRING_CHANGES = ['text', 'label', 'x', 'y', 'x1', 'x2', 'y1', 'y2'] as const;
const ANCHOR_CHANGES = ['x', 'y', 'x1', 'x2', 'y1', 'y2'] as const;
/** The fields a note editor may change. @throws Never. */
interface AnnotationChanges {
  text?: string;
  label?: string;
  x?: string;
  y?: string;
  x1?: string;
  x2?: string;
  y1?: string;
  y2?: string;
  connector?: boolean;
  phone?: 'show' | 'notes' | 'hide';
  /** A hex color, or empty to go back to the theme's: a range's band, a line's rule, a note's text. */
  color?: string;
  /** From 0 to 1. */
  opacity?: number;
  fillPattern?: 'none' | 'hatch';
}

function readNoteColor(value: unknown, field: FieldPath): string {
  const color = readString(value, field);
  if (color === '') return color;
  const hex = normalizedHex(color);
  if (hex === undefined)
    throw new OperationInputError(
      `“${nameOf(field)}” must be a hex color (# and three or six hex digits) or empty for the theme’s color, not “${color}”.`,
    );
  return hex;
}

function readOpacity(value: unknown, field: FieldPath): number {
  const opacity = readNumber(value, field);
  if (opacity < 0 || opacity > 1)
    throw new OperationInputError(`“${nameOf(field)}” must be from 0 to 1, not ${opacity}.`);
  return opacity;
}

function readChanges(input: unknown): AnnotationChanges {
  readObject(input, 'changes');
  const changes: AnnotationChanges = {};
  for (const key of STRING_CHANGES) {
    const value = readOptional(input, ['changes', key], readString);
    if (value !== undefined) changes[key] = value;
  }
  const connector = readOptional(input, ['changes', 'connector'], readBoolean);
  if (connector !== undefined) changes.connector = connector;
  const phone = readOptional(input, ['changes', 'phone'], (value, field) =>
    readOneOf(value, field, ['show', 'notes', 'hide']),
  );
  if (phone !== undefined) changes.phone = phone;
  const color = readOptional(input, ['changes', 'color'], readNoteColor);
  if (color !== undefined) changes.color = color;
  const opacity = readOptional(input, ['changes', 'opacity'], readOpacity);
  if (opacity !== undefined) changes.opacity = opacity;
  const fillPattern = readOptional(input, ['changes', 'fillPattern'], readRangePattern);
  if (fillPattern !== undefined) changes.fillPattern = fillPattern;
  if (!Object.keys(changes).length)
    throw new OperationInputError('“changes” must name at least one field to change.');
  return changes;
}

function checkFields(note: Annotation, changes: AnnotationChanges): void {
  if (changes.phone === 'notes' && note.type !== 'text')
    throw new OperationInputError('Only text notes can move to the numbered list.');
  const rules = [
    ['text', note.type === 'text', 'text notes'],
    ['label', note.type !== 'text', 'ranges and lines'],
    [
      'x',
      note.type === 'text' || (note.type === 'refline' && note.x !== undefined),
      'text notes and vertical lines',
    ],
    [
      'y',
      note.type === 'text' || (note.type === 'refline' && note.y !== undefined),
      'text notes and horizontal lines',
    ],
    ['x1', note.type === 'range', 'ranges'],
    ['x2', note.type === 'range', 'ranges'],
    ['y1', note.type === 'range', 'ranges'],
    ['y2', note.type === 'range', 'ranges'],
    ['connector', note.type === 'text', 'text notes'],
    // OpenChart draws opacity only on a range's band.
    ['opacity', note.type === 'range', 'ranges'],
    ['fillPattern', note.type === 'range', 'ranges'],
  ] as const;
  for (const [field, allowed, types] of rules) {
    if (changes[field] !== undefined && !allowed)
      throw new OperationInputError(`“changes.${field}” applies to ${types}.`);
  }
}

function applyChanges(chart: ChartSpec, note: Annotation, changes: AnnotationChanges): Annotation {
  const anchors = Object.fromEntries(
    ANCHOR_CHANGES.flatMap((key) => {
      const value = changes[key];
      return value === undefined
        ? []
        : [[key, anchorOf(chart, key.startsWith('x') ? 'x' : 'y', value)]];
    }),
  );
  const updated = { ...note, ...anchors };
  if (updated.type === 'text') {
    if (changes.text !== undefined) updated.text = changes.text;
    if (changes.connector === false) updated.connector = false;
    else if (
      changes.connector === true &&
      typeof updated.connector !== 'string' &&
      typeof updated.connector !== 'object'
    )
      delete updated.connector;
  } else if (changes.label !== undefined) updated.label = changes.label;
  if (changes.color !== undefined) {
    const paint = updated.type === 'refline' ? 'stroke' : 'fill';
    if (changes.color === '') delete updated[paint];
    else updated[paint] = changes.color;
  }
  if (changes.opacity !== undefined) updated.opacity = changes.opacity;
  if (updated.type === 'range' && changes.fillPattern !== undefined)
    updated.fillPattern = changes.fillPattern;
  if (changes.phone === 'show') updated.responsive = false;
  else if (changes.phone === 'notes') delete updated.responsive;
  else if (changes.phone === 'hide') updated.responsive = 'hide';
  return updated;
}

function updateLabel(changes: AnnotationChanges, before: StudioProject, id: string): string {
  const { note } = findNote(requireChart(before), id);
  const name = noteLabel(note.type === 'text' ? note.text : (note.label ?? ''));
  const fields = Object.keys(changes);
  if (fields.every((field) => ANCHOR_CHANGES.some((anchor) => anchor === field)))
    return `Move ${name}`;
  if (fields.length !== 1) return `Edit ${name}`;
  if (changes.phone === 'show') return `Show ${name} on phones`;
  if (changes.phone === 'hide') return `Hide ${name} on phones`;
  if (changes.phone === 'notes') return `Let ${name} move below the chart on phones`;
  if (changes.connector === true) return `Draw a connector for ${name}`;
  if (changes.connector === false) return `Remove the connector from ${name}`;
  if (changes.fillPattern === 'hatch') return `Add stripes to ${name}`;
  if (changes.fillPattern === 'none') return `Remove stripes from ${name}`;
  if (changes.color === '') return `Use the theme color for ${name}`;
  if (changes.color !== undefined) return `Set the color of ${name} to ${changes.color}`;
  if (changes.opacity !== undefined)
    return `Set the opacity of ${name} to ${Math.round(changes.opacity * 100)}%`;
  return `Edit ${name}`;
}
/** Operations for note settings. @throws Through each operation's parse and run. */
export const annotationUpdateOperations = [
  defineOperation({
    name: 'annotation.update',
    callInput: callInput<{ ref: RefInput; changes: AnnotationChanges }>(),
    parse: (input) => ({ ref: readAnnotationRef(input), changes: readChanges(input) }),
    label: ({ ref, changes }, before) => updateLabel(changes, before, ref.id),
    run(project, { ref, changes }) {
      const chart = requireChart(project);
      const { note, index } = findNote(chart, ref.id);
      checkFields(note, changes);
      const annotations = [...(chart.annotations ?? [])];
      const updated = applyChanges(chart, note, changes);
      if (updated.type === 'range') {
        if (updated.x1 !== undefined && updated.x2 !== undefined)
          checkRangeOrder(chart, 'x', updated.x1, updated.x2);
        if (updated.y1 !== undefined && updated.y2 !== undefined)
          checkRangeOrder(chart, 'y', updated.y1, updated.y2);
      }
      annotations[index] = updated;
      return updateSpec(project, { ...chart, annotations });
    },
  }),
] as const satisfies readonly AnyOperationDef[];
