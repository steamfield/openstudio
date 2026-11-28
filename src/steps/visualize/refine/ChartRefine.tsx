import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { AxisSection } from './AxisSection';
import { ColorsSection } from './ColorsSection';
import { checkedEncoding } from './chart-options';
import { LabelsSection } from './LabelsSection';
import { MarkSection } from './MarkSection';
import { SortingSection } from './SortingSection';

/**
 * Refine for charts: the sections in RFC 06 order, with the encoding guard.
 * Every encoding change from a section goes through `checkedEncoding`; a throw
 * shows its message at the top of the panel and leaves the chart unchanged.
 */

/** Props for {@link ChartRefine}. */
export interface ChartRefineProps {
  /** The chart being refined. */
  chart: ChartSpec;
  /** Commits the edited chart as one undoable change. */
  onChange(spec: ChartSpec): void;
}

/** The chart Refine body. */
export function ChartRefine({ chart, onChange }: ChartRefineProps): JSX.Element {
  const [error, setError] = useState('');
  const hasCategories = [chart.encoding.x, chart.encoding.y].some(
    (channel) => channel?.type === 'nominal' || channel?.type === 'ordinal',
  );
  const onEncoding = (encoding: Encoding) => {
    try {
      onChange(checkedEncoding(chart, encoding));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <div>
      {error && (
        <p role="alert" className="type-caption px-3 pt-2 text-danger">
          {error}
        </p>
      )}
      <AxisSection chart={chart} axis="x" onEncoding={onEncoding} />
      <AxisSection chart={chart} axis="y" onEncoding={onEncoding} />
      <ColorsSection chart={chart} onChange={onChange} onEncoding={onEncoding} />
      <LabelsSection chart={chart} onChange={onChange} />
      <MarkSection chart={chart} onChange={onChange} onEncoding={onEncoding} />
      {hasCategories && <SortingSection chart={chart} onEncoding={onEncoding} />}
    </div>
  );
}
