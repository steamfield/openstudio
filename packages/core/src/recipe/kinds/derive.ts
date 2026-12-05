/** The derive step kind validates, describes and runs one row-preserving transform. */

import type {
  CalculateTransform,
  DownsampleTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { ProjectFormatError } from '../../errors';
import { OperationInputError } from '../../operations/types';
import { parseTransform, ROW_PRESERVING_KEYS } from '../transform-parse';
import { columnsAfterTransform, transformReads, transformWrites } from '../transforms';
import type { DeriveTransform } from '../types';
import { type Rename, renamedName, type StepKind, type StepOf } from './types';

const OPERATOR_SYMBOLS: Readonly<Record<string, string>> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};
const DEFAULT_MAXBINS = 10;
const STEP_FIELDS = new Set(['id', 'owner', 'kind', 'transform']);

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
  if (Object.keys(step).some((key) => !STEP_FIELDS.has(key))) return false;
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

function windowText(transform: WindowTransform): string {
  return transform.window
    .map(({ op, field }) => {
      if (op === 'cumsum') return `running total of ${field}${groupedText(transform.groupby)}`;
      const [start, end] = transform.frame ?? [null, 0];
      const frame = start !== null && end !== null ? `${end - start + 1}-row rolling ` : '';
      return `${frame}${op} of ${field}${groupedText(transform.groupby)}`;
    })
    .join('; ');
}

function transformText(transform: DeriveTransform): string {
  if ('calculate' in transform) return calculateText(transform);
  if ('window' in transform) return windowText(transform);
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
 * The derive step kind.
 * @throws ProjectFormatError from after when a read is missing or an output name is taken.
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
  after(step, before) {
    for (const column of deriveKind.reads(step))
      if (!before.columns.has(column))
        throw new ProjectFormatError(
          `${column} is missing. Derived steps read only columns that exist at their place in the recipe.`,
        );
    const writes = transformWrites(step.transform);
    for (const { name } of writes)
      if (before.columns.has(name))
        throw new ProjectFormatError(`${name} is already a column. Choose another name.`);
    const fields = writes.length
      ? {
          ...before.fields,
          ...Object.fromEntries(writes.map(({ name, type }) => [name, { type: type ?? 'number' }])),
        }
      : before.fields;
    return { ...before, columns: columnsAfterTransform(before.columns, step.transform), fields };
  },
  run: (rows, { transform }) => runTransforms(rows, [transform]),
  label: ({ transform }) => `Derived: ${transformText(transform)}`,
  renamed: (step, rename) => ({ ...step, transform: renamedTransform(step.transform, rename) }),
};
