/**
 * ScaleHistogram: the distribution of a map's values as `line-control` bars on a `line-strong`
 * baseline, with each class break as an `ink` line and a diverging midpoint as a dashed one, their
 * values under them in `type-data` as the map's legend writes them, and the sentences that read it
 * in `type-caption`. A label that would touch another at the plot's width goes on a second row,
 * and is left out only when it would touch one there too, the ends kept; every marker is still an
 * image named for its value. A group named by its visible "Values" label.
 */
import { type JSX, useCallback, useId, useState } from 'react';
import { classes } from '../../../../ui';
import {
  type AxisLabel,
  type AxisMark,
  axisLabels,
  axisMarks,
  estimatedLabelWidth,
} from './histogram-axis';
import type { HistogramBin } from './scale-reading';
import { useTextWidth } from './use-text-width';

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
  /** Writes a value as the map's legend does ("67.3M", "4.60"). */
  format?: (value: number) => string;
}

/** The narrowest the Refine panel draws the plot, until the first measure. */
const NARROWEST_PLOT = 280;

const ANCHORS: Record<AxisLabel['anchor'], string> = {
  start: 'translate-x-0',
  middle: '-translate-x-1/2',
  end: '-translate-x-full',
};

/** The plot's width in pixels, followed as the panel resizes, and a ref for the plot. */
function usePlotWidth() {
  const [width, setWidth] = useState(NARROWEST_PLOT);
  const plot = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    setWidth(element.clientWidth || NARROWEST_PLOT);
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { plot, width };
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

function Markers({
  marks,
  format,
}: {
  marks: readonly AxisMark[];
  format: (value: number) => string;
}) {
  return marks
    .filter(({ kind }) => kind !== 'end')
    .map(({ value, at, kind }) => (
      <span
        key={`${kind}-${value}`}
        role="img"
        aria-label={`${kind === 'midpoint' ? 'Midpoint' : 'Break'} at ${format(value)}`}
        className={classes(
          'absolute -top-1 -bottom-1 w-0 border-l border-ink',
          kind === 'midpoint' && 'border-dashed',
        )}
        style={{ left: `${at * 100}%` }}
      />
    ));
}

/**
 * The labels under the plot, one row tall unless a label needed the second. `sample` takes the
 * row's `type-data` element, whose font the labels are measured in.
 */
function Labels({
  labels,
  sample,
}: {
  labels: readonly AxisLabel[];
  sample: (element: HTMLElement | null) => void;
}) {
  const twoRows = labels.some(({ row }) => row === 1);
  return (
    <div
      ref={sample}
      aria-hidden="true"
      className={classes('type-data relative', twoRows ? 'h-8' : 'h-4')}
    >
      {labels.map(({ value, at, kind, text, anchor, row }) => (
        <span
          key={`${kind}-${value}`}
          className={classes(
            'type-data absolute whitespace-nowrap',
            row === 1 ? 'top-4' : 'top-0',
            kind === 'end' ? 'text-muted' : 'text-ink-2',
            ANCHORS[anchor],
          )}
          style={{ left: `${at * 100}%` }}
        >
          {text}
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
  format = String,
}: ScaleHistogramProps): JSX.Element {
  const labelId = useId();
  const { plot, width } = usePlotWidth();
  const { sample, width: textWidth } = useTextWidth(estimatedLabelWidth);
  const marks = axisMarks(bins, breaks, midpoint);
  return (
    <fieldset aria-labelledby={labelId} className="grid min-w-0 gap-1">
      <span id={labelId} className="type-label text-ink-2">
        Values
      </span>
      {bins.length > 0 && (
        <>
          <div ref={plot} className="relative mt-2 h-12 border-b border-line-strong">
            <Bars bins={bins} />
            <Markers marks={marks} format={format} />
          </div>
          <Labels labels={axisLabels(marks, width, format, textWidth)} sample={sample} />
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
