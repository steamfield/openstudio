/** Calculates change between two observations per label on the prepared table. */
import { fieldType } from '../document';
import { OperationInputError } from '../operations/types';
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { cellText } from '../reading/cells';
import type { ColumnFormat } from '../reading/types';
import { withheldColumns } from './withheld';

/** Wide inputs name two columns. Long inputs name two values of a time column. */
export type CompareInput = {
  label: string;
  measure: 'absolute' | 'percent';
  ranking: 'largestGain' | 'largestDecline' | 'all';
  start: string;
  end: string;
} & ({ shape: 'wide' } | { shape: 'long'; time: string; value: string });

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
  const names = input.shape === 'wide' ? [input.label] : [input.label, input.time];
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

function observations(project: StudioProject, input: CompareInput) {
  const groups = new Map<string, Partial<Pair>>();
  const periods = new Set<string>();
  let omitted = 0;
  for (const row of project.spec.data) {
    const period = input.shape === 'long' ? key(row[input.time]) : undefined;
    if (period !== undefined && period !== input.start && period !== input.end) continue;
    const label = key(row[input.label]);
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
  const text = cellText(Number(value.toPrecision(15)), format);
  return value > 0 ? `+${text}` : text.replace(/^-/, '−');
}

/** Rounds only for display and for checking the exact percentage the author sees. */
export function displayedPercent(percent: number) {
  return Number(percent.toFixed(2));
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
  const absoluteText = absolute === null ? `Missing ${missing}.` : signed(absolute, format);
  const percentText =
    percent === null ? `Undefined because ${reason}.` : `${signed(displayedPercent(percent))}%`;
  return { label, start, end, absolute, percent, absoluteText, percentText };
}

// Compare each value to the extreme, never to the last near-tie in input order.
const RELATIVE_EPSILON = 1e-12;
function rank(rows: ComparedRow[], input: CompareInput) {
  const comparable = rows.filter((row) => row[input.measure] !== null);
  if (!comparable.length)
    return {
      leaders: [],
      conclusion:
        input.measure === 'percent'
          ? 'There were no comparable baselines.'
          : 'There were no complete pairs.',
    };
  return rankedConclusion(comparable, input);
}

function rankedConclusion(comparable: ComparedRow[], input: CompareInput) {
  const measure = input.measure === 'percent' ? 'percentage' : 'absolute';
  if (input.ranking === 'all')
    return {
      leaders: [],
      conclusion: `${measure === 'percentage' ? 'Percentage' : 'Absolute'} change by ${input.label} from ${input.start} to ${input.end}.`,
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
  const leaders = comparable
    .filter((row) => extreme - score(row) <= Math.abs(extreme) * RELATIVE_EPSILON)
    .map((row) => row.label)
    .sort();
  const names = new Intl.ListFormat('en').format(leaders);
  const tied = leaders.length > 1;
  if (extreme === 0)
    return {
      leaders,
      conclusion: `There was no ${direction}. ${names} ${tied ? 'were' : 'was'} unchanged.`,
    };
  const amount = input.measure === 'percent' ? best.percentText : best.absoluteText;
  return {
    leaders,
    conclusion: `${names} ${tied ? 'tied for' : 'had'} the largest ${measure} ${direction} at ${amount}.`,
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
    const format = project.columns?.[input.shape === 'wide' ? input.end : input.value]?.format;
    const rows = Array.from(groups, ([label, pair]) => changes(label, pair, input, format));
    return { ok: true, comparison: { input, rows, omitted, ...rank(rows, input) } };
  } catch (error) {
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
}
