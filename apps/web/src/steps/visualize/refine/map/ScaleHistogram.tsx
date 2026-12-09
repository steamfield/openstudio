/**
 * ScaleHistogram: the distribution of a map's values as `line-control` bars on a `line-strong`
 * baseline, with each class break as an `ink` line and a diverging midpoint as a dashed one, their
 * values under them in `type-data`, and the sentences that read it in `type-caption`. A group
 * named by its visible "Values" label; each marker is an image named for its value.
 */
import { type JSX, useId } from 'react';
import { classes } from '../../../../ui';
import { type HistogramBin, tidy } from './scale-reading';
import { axisText } from './scale-wording';

/** Props for {@link ScaleHistogram}. */
export interface ScaleHistogramProps {
  /** The bars, lowest values first; empty when there are no values. */
  bins: readonly HistogramBin[];
  /** The class breaks the map draws, ascending; empty for a continuous scale. */
  breaks: readonly number[];
  /** The diverging midpoint, marked when it falls within the values. */
  midpoint?: number;
  /** What the histogram shows, one sentence per line. */
  sentences: readonly string[];
}

/** A value's place along the axis, as a share of the way from the lowest to the highest value. */
interface Mark {
  value: number;
  at: number;
  kind: 'break' | 'midpoint' | 'end';
}

/** Two labels closer than this share of the width go on separate rows so they never overlap. */
const LABEL_GAP = 0.08;

function axisMarks(bins: readonly HistogramBin[], breaks: readonly number[], midpoint?: number) {
  const lowest = bins[0]?.lower ?? 0;
  const highest = bins.at(-1)?.upper ?? 0;
  const span = highest - lowest;
  const at = (value: number) =>
    span > 0 ? Math.min(1, Math.max(0, (value - lowest) / span)) : 0.5;
  // Equal counts over tied values can put two breaks at one value; that is one place on the axis.
  const marks: Mark[] = [...new Set(breaks)].map((value) => ({
    value,
    at: at(value),
    kind: 'break',
  }));
  if (midpoint !== undefined && midpoint >= lowest && midpoint <= highest)
    marks.push({ value: midpoint, at: at(midpoint), kind: 'midpoint' });
  if (breaks.length === 0 && bins.length > 0)
    marks.push(
      { value: tidy(lowest), at: 0, kind: 'end' },
      ...(span > 0 ? [{ value: tidy(highest), at: 1, kind: 'end' as const }] : []),
    );
  return marks.sort((a, b) => a.at - b.at);
}

/** The row each label sits on: the first row whose last label is far enough to the left. */
function labelRows(marks: readonly Mark[]): number[] {
  const rowEnds: number[] = [];
  return marks.map(({ at }) => {
    const free = rowEnds.findIndex((end) => at - end >= LABEL_GAP);
    const row = free === -1 ? rowEnds.length : free;
    rowEnds[row] = at;
    return row;
  });
}

/** Where a label sits along the axis: centered on its mark, or held inside at either end. */
function labelPlacement(at: number): string {
  if (at < LABEL_GAP / 2) return 'translate-x-0';
  if (at > 1 - LABEL_GAP / 2) return '-translate-x-full';
  return '-translate-x-1/2';
}

function Bars({ bins }: { bins: readonly HistogramBin[] }) {
  const tallest = Math.max(1, ...bins.map(({ count }) => count));
  return (
    <div aria-hidden="true" className="flex h-full items-end gap-px">
      {bins.map((bin) => (
        <span
          key={bin.lower}
          className="flex-1 bg-line-control"
          style={{ height: `${(bin.count / tallest) * 100}%` }}
        />
      ))}
    </div>
  );
}

function Markers({ marks }: { marks: readonly Mark[] }) {
  return marks
    .filter(({ kind }) => kind !== 'end')
    .map(({ value, at, kind }) => (
      <span
        key={`${kind}-${value}`}
        role="img"
        aria-label={`${kind === 'midpoint' ? 'Midpoint' : 'Break'} at ${axisText(value)}`}
        className={classes(
          'absolute -top-1 -bottom-1 w-0 border-l border-ink',
          kind === 'midpoint' && 'border-dashed',
        )}
        style={{ left: `${at * 100}%` }}
      />
    ));
}

function Labels({ marks }: { marks: readonly Mark[] }) {
  const rows = labelRows(marks);
  const height = Math.max(1, ...rows.map((row) => row + 1));
  return (
    <div aria-hidden="true" className={classes('relative', height > 1 ? 'h-8' : 'h-4')}>
      {marks.map(({ value, at, kind }, index) => (
        <span
          key={`${kind}-${value}`}
          className={classes(
            'type-data absolute whitespace-nowrap',
            kind === 'end' ? 'text-muted' : 'text-ink-2',
            rows[index] === 1 ? 'top-4' : 'top-0',
            labelPlacement(at),
          )}
          style={{ left: `${at * 100}%` }}
        >
          {axisText(value)}
        </span>
      ))}
    </div>
  );
}

/**
 * The histogram of a map's values with its class breaks and midpoint marked. With no values it
 * draws no plot, only its label and the sentences saying why.
 */
export function ScaleHistogram({
  bins,
  breaks,
  midpoint,
  sentences,
}: ScaleHistogramProps): JSX.Element {
  const labelId = useId();
  const marks = axisMarks(bins, breaks, midpoint);
  return (
    <fieldset aria-labelledby={labelId} className="grid min-w-0 gap-1">
      <span id={labelId} className="type-label text-ink-2">
        Values
      </span>
      {bins.length > 0 && (
        <>
          <div className="relative mt-2 h-12 border-b border-line-strong">
            <Bars bins={bins} />
            <Markers marks={marks} />
          </div>
          <Labels marks={marks} />
        </>
      )}
      {sentences.map((sentence) => (
        <p key={sentence} className="type-caption text-muted">
          {sentence}
        </p>
      ))}
    </fieldset>
  );
}
