/** Calculates change between two observations per label on the prepared table. */
import { fieldType } from '../document';
import { decimalsIn } from '../number-format';
import { OperationInputError } from '../operations/types';
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { cellText } from '../reading/cells';
import { PLAIN_NUMBER } from '../reading/numbers';
import type { ColumnFormat } from '../reading/types';
import { axisConfigOf } from '../refine/readers';
import { chartOf } from '../spec-kind';
import { withheldColumns } from './withheld';

/** Wide inputs name two columns. Long inputs name two values of a time column. */
export type CompareInput = {
  measure: 'absolute' | 'percent';
  ranking: 'largestGain' | 'largestDecline' | 'all';
  start: string;
  end: string;
} & (
  | { shape: 'wide'; label: string }
  | { shape: 'long'; label?: string; time: string; value: string }
);

interface Pair {
  start: number | null;
  end: number | null;
}

/** Raw changes for ranking and formatted changes for the table and its conclusion. */
export interface ComparedRow extends Pair {
  label: string;
  absolute: number | null;
  /** Percentage change, with 100 representing a doubling. */
  percent: number | null;
  absoluteText: string;
  percentText: string;
}

/** A checked comparison, including the number of rows with no label. */
export interface Comparison {
  input: CompareInput;
  rows: ComparedRow[];
  leaders: string[];
  conclusion: string;
  omitted: number;
}

/** A comparison, or why these fields can't be compared. */
export type CompareOutcome = { ok: true; comparison: Comparison } | { ok: false; message: string };

const TWO_PERIODS = 'Choose two different periods present in the table.';
const DUPLICATE = 'More than one row has the same label and period. Choose a unique label.';

function checkColumns(project: StudioProject, input: CompareInput, withheld: readonly string[]) {
  const blocked = withheldColumns(project).rows;
  const { data, fields } = project.spec;
  const numeric = input.shape === 'wide' ? [input.start, input.end] : [input.value];
  if (input.shape === 'long' && input.label === input.time)
    throw new OperationInputError(
      'Choose a label other than the time column, or choose Single series.',
    );
  const names = input.label === undefined ? [] : [input.label];
  if (input.shape === 'long') names.push(input.time);
  for (const field of [...names, ...numeric]) {
    if (blocked.has(field) || withheld.includes(field))
      throw new OperationInputError(`“${field}” is withheld. Choose another column.`);
    if (!data.some((row) => Object.hasOwn(row, field)))
      throw new OperationInputError(`Choose an available column instead of “${field}”.`);
  }
  for (const field of numeric)
    if (fieldType(data, field, fields) !== 'number')
      throw new OperationInputError(`“${field}” is not a number column. Choose a number column.`);
  if (input.start === input.end) throw new OperationInputError(TWO_PERIODS);
}

function key(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function amount(value: unknown) {
  const text = key(value).trim();
  return text && Number.isFinite(Number(text)) ? Number(text) : null;
}

function seriesName(project: StudioProject, input: CompareInput) {
  if (input.shape === 'wide') return input.label;
  const label = project.spec.fields?.[input.value]?.label?.trim();
  if (label && label !== input.value) return label;
  if (!/[_-]/.test(input.value)) return input.value;
  const words = input.value.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : input.value;
}

function observations(project: StudioProject, input: CompareInput) {
  const series = seriesName(project, input);
  const groups = new Map<string, Partial<Pair>>();
  const periods = new Set<string>();
  let omitted = 0;
  for (const row of project.spec.data) {
    const period = input.shape === 'long' ? key(row[input.time]) : undefined;
    if (period !== undefined && period !== input.start && period !== input.end) continue;
    const label = input.label === undefined ? series : key(row[input.label]);
    if (!label.trim()) {
      omitted++;
      continue;
    }
    const pair = groups.get(label) ?? {};
    if (input.shape === 'long') {
      const side = period === input.start ? 'start' : 'end';
      if (side in pair) throw new OperationInputError(DUPLICATE);
      pair[side] = amount(row[input.value]);
      periods.add(side);
    } else {
      if (groups.has(label)) throw new OperationInputError(DUPLICATE);
      pair.start = amount(row[input.start]);
      pair.end = amount(row[input.end]);
    }
    groups.set(label, pair);
  }
  if (input.shape === 'long' && periods.size !== 2) throw new OperationInputError(TWO_PERIODS);
  return { groups, omitted };
}

function signed(value: number, format?: ColumnFormat) {
  const text = cellText(value, format);
  return value > 0 ? `+${text}` : text.replace(/^-/, '−');
}

// Keep small changes distinguishable even below the last displayed decimal.
function displayedAmount(value: number) {
  return Number(value.toFixed(3)) || Number(value.toPrecision(3));
}

function displayedDifference(start: number, end: number) {
  const difference = end - start;
  const left = decimalsIn([start], Infinity);
  const right = decimalsIn([end], Infinity);
  // Whole numbers in the worksheet lose any trailing zeros when imported.
  const places = left && right ? Math.min(left, right) : Math.max(left, right);
  // Significant digits also work for tiny differences beyond toFixed's 100-place limit.
  const exponent = Number(difference.toExponential().split('e')[1]);
  const digits = Math.max(1, exponent + places + 1);
  return displayedAmount(digits > 17 ? difference : Number(difference.toPrecision(digits)));
}

const HALF_PERCENT_STEP = 0.005;
function percentageText(percent: number) {
  if (percent !== 0 && Math.abs(percent) < HALF_PERCENT_STEP)
    return percent > 0 ? 'less than +0.01%' : 'between −0.01% and 0%';
  return `${signed(displayedPercent(percent))}%`;
}

/** Rounds only for display and for checking the exact percentage the author sees. */
export function displayedPercent(percent: number) {
  return Number(percent.toFixed(2)) || percent;
}

function comparisonFormat(project: StudioProject, field: string): ColumnFormat | undefined {
  const format = project.columns?.[field]?.format;
  const number = format?.type === 'number' ? format.number : PLAIN_NUMBER;
  if (number.prefix || number.suffix) return format;
  const unit =
    project.spec.fields?.[field]?.unit ??
    project.sourceFields?.[field]?.unit ??
    project.columns?.[field]?.unit;
  if (typeof unit === 'string' && unit.trim())
    return { type: 'number', number: { ...number, suffix: ` ${unit.trim()}` } };
  const encoding = chartOf(project.spec)?.encoding;
  const channel = [encoding?.x, encoding?.y].find(
    (item) => item?.field === field && item.type === 'quantitative',
  );
  const axis = axisConfigOf(channel);
  if (!axis.labelPrefix && !axis.labelSuffix) return format;
  return {
    type: 'number',
    number: { ...number, prefix: axis.labelPrefix ?? '', suffix: axis.labelSuffix ?? '' },
  };
}

function changes(
  label: string,
  { start = null, end = null }: Partial<Pair>,
  input: CompareInput,
  format?: ColumnFormat,
): ComparedRow {
  const absolute = start === null || end === null ? null : end - start;
  const percent =
    absolute !== null && start !== null && start > 0 ? (absolute / start) * 100 : null;
  if (
    (absolute !== null && !Number.isFinite(absolute)) ||
    (percent !== null && !Number.isFinite(percent))
  )
    throw new OperationInputError('The change is too large to calculate. Choose smaller values.');
  const missing = start === null ? input.start : input.end;
  const reason =
    start === null || end === null
      ? `${missing} is missing`
      : `${input.start} is ${start === 0 ? 'zero' : 'negative'}`;
  const absoluteText =
    start === null || end === null
      ? `Missing ${missing}.`
      : signed(displayedDifference(start, end), format);
  const percentText = percent === null ? `Undefined because ${reason}.` : percentageText(percent);
  return { label, start, end, absolute, percent, absoluteText, percentText };
}

// Subtraction error scales with the observations even when their difference is tiny.
function tolerance({ start, end }: ComparedRow, measure: CompareInput['measure']) {
  if (start === null || end === null) return 0;
  const error = Math.max(Math.abs(start), Math.abs(end)) * Number.EPSILON * 4;
  return measure === 'percent' ? (error / start) * 100 : error;
}

function seriesConclusion(
  row: ComparedRow,
  measure: CompareInput['measure'],
  format?: ColumnFormat,
) {
  const start = cellText(displayedAmount(row.start!), format);
  const end = cellText(displayedAmount(row.end!), format);
  if (row.absolute === 0) return `${row.label} was unchanged at ${start}.`;
  const direction = (row.absolute ?? 0) > 0 ? 'rose' : 'fell';
  const change = measure === 'percent' ? row.percentText : row.absoluteText;
  return `${row.label} ${direction} from ${start} to ${end}, ${change}.`;
}

function rank(rows: ComparedRow[], input: CompareInput, format?: ColumnFormat) {
  const comparable = rows.filter((row) => row[input.measure] !== null);
  if (!comparable.length)
    return {
      leaders: [],
      conclusion:
        input.measure === 'percent'
          ? 'There were no comparable baselines.'
          : 'There were no complete pairs.',
    };
  if (input.label === undefined)
    return {
      leaders: [],
      conclusion: seriesConclusion(comparable[0], input.measure, format),
    };
  return rankedConclusion(comparable, input);
}

function rankedConclusion(
  comparable: ComparedRow[],
  input: CompareInput,
): Pick<Comparison, 'leaders' | 'conclusion'> {
  const measure = input.measure === 'percent' ? 'percentage' : 'absolute';
  if (input.ranking === 'all')
    return {
      leaders: [],
      conclusion: (['largestGain', 'largestDecline'] as const)
        .map((ranking) => rankedConclusion(comparable, { ...input, ranking }).conclusion)
        .join(' '),
    };
  const gain = input.ranking === 'largestGain';
  const direction = gain ? 'gain' : 'decline';
  const score = (row: ComparedRow) => (row[input.measure] ?? 0) * (gain ? 1 : -1);
  const best = comparable.reduce((a, b) => (score(a) > score(b) ? a : b));
  const extreme = score(best);
  if (extreme < 0)
    return {
      leaders: [],
      conclusion: `There was no ${direction}. All comparable values ${gain ? 'declined' : 'increased'}.`,
    };
  const noise = tolerance(best, input.measure);
  const leaders = comparable
    .filter(
      (row) =>
        Math.sign(score(row)) === Math.sign(extreme) &&
        extreme - score(row) <= Math.max(noise, tolerance(row, input.measure)),
    )
    .map((row) => row.label)
    .sort();
  const names = new Intl.ListFormat('en').format(leaders);
  const tied = leaders.length > 1;
  if (extreme === 0)
    return {
      leaders,
      conclusion: `There was no ${direction}. ${names} ${tied ? 'were' : 'was'} unchanged.`,
    };
  const between = input.measure === 'percent' && !gain && extreme < HALF_PERCENT_STEP;
  const amount = input.measure === 'percent' ? best.percentText : best.absoluteText;
  return {
    leaders,
    conclusion: `${names} ${tied ? 'tied for' : 'had'} the largest ${measure} ${direction} ${between ? '' : 'at '}${amount}.`,
  };
}

/** Compares the prepared rows without combining duplicates or reading withheld values. */
export function compareValues(
  project: StudioProject,
  input: CompareInput,
  { withheld = [] }: { withheld?: readonly string[] } = {},
): CompareOutcome {
  const problem = preparationProblem(project);
  if (problem) return { ok: false, message: problem };
  try {
    checkColumns(project, input, withheld);
    const { groups, omitted } = observations(project, input);
    const field = input.shape === 'wide' ? input.end : input.value;
    const format = comparisonFormat(project, field);
    const rows = Array.from(groups, ([label, pair]) => changes(label, pair, input, format));
    return { ok: true, comparison: { input, rows, omitted, ...rank(rows, input, format) } };
  } catch (error) {
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
}
