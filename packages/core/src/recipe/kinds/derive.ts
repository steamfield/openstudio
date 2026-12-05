/** The derive step kind validates, describes and runs one row-preserving transform. */

import type {
  CalculateTransform,
  DownsampleTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { fieldType } from '../../document';
import { ProjectFormatError } from '../../errors';
import { RESERVED_HEADINGS } from '../../import/table';
import { OperationInputError } from '../../operations/types';
import { parseTransform, ROW_PRESERVING_KEYS } from '../transform-parse';
import {
  columnsAfterTransform,
  type TransformRead,
  transformReads,
  transformWrites,
} from '../transforms';
import type { DeriveTransform } from '../types';
import {
  type Rename,
  renamedName,
  type StepContext,
  type StepKind,
  type StepOf,
  type StepShape,
} from './types';

const OPERATOR_SYMBOLS: Readonly<Record<string, string>> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};
const DEFAULT_MAXBINS = 10;
const ANALYTIC_KEY = Object.keys({ window: true })[0] as keyof { window: true };
const FRAME_OPS = new Set(['mean', 'sum', 'min', 'max', 'count']);

/** Compare parsed values without requiring optional properties the parser fills with undefined. */
function sameTransform(parsed: unknown, stored: unknown): boolean {
  if (Object.is(parsed, stored)) return true;
  if (!parsed || !stored || typeof parsed !== 'object' || typeof stored !== 'object') return false;
  if (Array.isArray(parsed) || Array.isArray(stored))
    return (
      Array.isArray(parsed) &&
      Array.isArray(stored) &&
      parsed.length === stored.length &&
      parsed.every((value, index) => sameTransform(value, stored[index]))
    );
  const expected = Object.entries(parsed);
  const actual = Object.entries(stored);
  return (
    actual.every(([key]) => Object.hasOwn(parsed, key)) &&
    expected.every(([key, value]) =>
      sameTransform(value, actual.find(([name]) => name === key)?.[1]),
    )
  );
}

/** Whether the saved transform has exactly the parsed shape.
 * @throws Error when the parser encounters an unexpected failure.
 */
function isFields(step: Record<string, unknown>): boolean {
  if ('owner' in step && step.owner !== 'data') return false;
  try {
    return sameTransform(
      parseTransform(step.transform, 'transform', ROW_PRESERVING_KEYS),
      step.transform,
    );
  } catch (error) {
    if (error instanceof OperationInputError) return false;
    throw error;
  }
}

function calculateText({
  calculate: { op, field, field2, value },
  as,
}: CalculateTransform): string {
  const operand = field2 ?? value;
  const symbol = OPERATOR_SYMBOLS[op];
  return symbol
    ? `${as} = ${field} ${symbol} ${operand}`
    : `${as} = ${op}(${field}${operand === undefined ? '' : `, ${operand}`})`;
}

function groupedText(groupby: string[] | undefined, word = 'by'): string {
  return groupby?.length ? ` ${word} ${groupby.join(', ')}` : '';
}

/** Describe the row range used by a frame aggregate. */
function frameText(op: string, field: string, frame: WindowTransform['frame']): string {
  const [start, end] = frame ?? [null, 0];
  if (start !== null && end === 0) return `${1 - start}-row rolling ${op} of ${field}`;
  if (start === null && end === 0) return `running ${op} of ${field}`;
  if (start === null && end === null) return `${op} of ${field}`;
  const offset = (value: number) => (value > 0 ? `+${value}` : String(value));
  return `${op} of ${field} over rows ${start === null ? 'first' : offset(start)} to ${end === null ? 'last' : offset(end)}`;
}

function windowText(transform: WindowTransform): string {
  return transform.window
    .map(({ op, field }) => {
      const text =
        op === 'cumsum'
          ? `running total of ${field}`
          : FRAME_OPS.has(op)
            ? frameText(op, field, transform.frame)
            : `${op} of ${field}`;
      return `${text}${groupedText(transform.groupby)}`;
    })
    .join('; ');
}

function transformText(transform: DeriveTransform): string {
  if ('calculate' in transform) return calculateText(transform);
  if (ANALYTIC_KEY in transform) return windowText(transform);
  if ('joinaggregate' in transform)
    return transform.joinaggregate
      .map(({ op, field }) => `${op} of ${field}${groupedText(transform.groupby)}`)
      .join('; ');
  if ('bin' in transform) {
    const bins = transform.bin;
    return `${transform.field} ${
      bins !== true && bins.step !== undefined
        ? `in bins of ${bins.step}`
        : `in ${bins === true ? DEFAULT_MAXBINS : (bins.maxbins ?? DEFAULT_MAXBINS)} bins`
    }`;
  }
  const { points, groupby } = transform.downsample;
  return `thinned to ${points} points${groupedText(groupby, 'per')}`;
}

/** Rename the thinning coordinates and grouping fields. */
function renamedDownsample(transform: DownsampleTransform, rename: Rename): DownsampleTransform {
  const name = (field: string) => renamedName(field, rename);
  const sample = transform.downsample;
  return {
    downsample: {
      ...sample,
      x: name(sample.x),
      y: typeof sample.y === 'string' ? name(sample.y) : sample.y.map(name),
      ...(sample.groupby === undefined ? {} : { groupby: sample.groupby.map(name) }),
    },
  };
}

/** Rename only read fields, leaving output names untouched. */
function renamedTransform(transform: DeriveTransform, rename: Rename): DeriveTransform {
  const name = (field: string) => renamedName(field, rename);
  if ('calculate' in transform) {
    const calculate = transform.calculate;
    return {
      ...transform,
      calculate: {
        ...calculate,
        field: name(calculate.field),
        ...(calculate.field2 === undefined ? {} : { field2: name(calculate.field2) }),
      },
    };
  }
  if ('bin' in transform) return { ...transform, field: name(transform.field) };
  if ('downsample' in transform) return renamedDownsample(transform, rename);
  const groupby = transform.groupby === undefined ? {} : { groupby: transform.groupby.map(name) };
  if ('joinaggregate' in transform)
    return {
      ...transform,
      ...groupby,
      joinaggregate: transform.joinaggregate.map((part) => ({ ...part, field: name(part.field) })),
    };
  return {
    ...transform,
    ...groupby,
    window: transform.window.map((part) => ({ ...part, field: name(part.field) })),
    sort: transform.sort.map((part) => ({ ...part, field: name(part.field) })),
  };
}

/**
 * Check each read against the columns and types at the step's position.
 * @throws ProjectFormatError when a read is missing or has an incompatible type.
 * @throws TypeError when a cell cannot be converted to text to infer its type.
 */
function checkReads(reads: TransformRead[], before: StepShape, context: StepContext): void {
  for (const { field, numeric, numericOrDate } of reads) {
    if (!before.columns.has(field))
      throw new ProjectFormatError(
        `${field} is missing. Derived steps read only columns that exist at their place in the recipe.`,
      );
    if (!numeric && !numericOrDate) continue;
    const type = fieldType(context.source, field, before.fields);
    if (numeric && type !== 'number')
      throw new ProjectFormatError(`${field} must be a number column for this derived step.`);
    if (numericOrDate && type !== 'number' && type !== 'date')
      throw new ProjectFormatError(
        `${field} must be a number or date column for this derived step.`,
      );
  }
}

/**
 * The derive step kind.
 * @throws ProjectFormatError from after when a read is missing, its type is incompatible or an output name is blank, reserved or taken.
 * @throws TypeError from after when a cell cannot be converted to text to infer its type.
 * @throws Error from run when OpenChart cannot run the transform.
 */
export const deriveKind: StepKind<StepOf<'derive'>> = {
  kind: 'derive',
  fieldNames: ['transform'],
  isFields,
  reads: ({ transform }) => [
    ...new Set(transformReads(transform, 'transform').map(({ field }) => field)),
  ],
  writes: ({ transform }) => transformWrites(transform).map(({ name }) => name),
  columns: ({ transform }, before) => columnsAfterTransform(before, transform),
  after(step, before, context) {
    checkReads(transformReads(step.transform, 'transform'), before, context);
    const writes = transformWrites(step.transform);
    const taken = new Set(before.columns);
    for (const { name } of writes) {
      if (!name.trim()) throw new ProjectFormatError('Name the new column.');
      if (RESERVED_HEADINGS.has(name))
        throw new ProjectFormatError('Choose another name for the new column.');
      if (taken.has(name))
        throw new ProjectFormatError(`${name} is already a column. Choose another name.`);
      taken.add(name);
    }
    const fields = writes.length
      ? {
          ...before.fields,
          ...Object.fromEntries(
            writes.map(({ name, field, type }) => [
              name,
              { type: type ?? fieldType(context.source, field ?? name, before.fields) },
            ]),
          ),
        }
      : before.fields;
    return { ...before, columns: columnsAfterTransform(before.columns, step.transform), fields };
  },
  run: (rows, { transform }) => runTransforms(rows, [transform]),
  label: ({ transform }) => `Derived: ${transformText(transform)}`,
  renamed: (step, rename) => ({ ...step, transform: renamedTransform(step.transform, rename) }),
};
