import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane c. One axis of a chart: Section "Horizontal axis" for x or "Vertical
 * axis" for y. Ports ChartControls.tsx:191-265 and, for a range's x, :302-319.
 *
 * Contract, in order:
 * - Select "X axis" / "Y axis" over the plotted fields (`fieldOptions`), through
 *   `fieldChannel`.
 * - DraftTextField "X axis title" / "Y axis title".
 * - Checkbox "Show axis".
 * - Quantitative channels: NumberFormatSelect "X value format" / "Y value
 *   format" (writes `format` and `axis.format`), and Select "Zero baseline"
 *   (`zeroBaselineValue` / `withZeroBaseline`).
 * - On the horizontal axis of a range: Select "Interval endpoint" (x2).
 * Every change goes out as a whole encoding through `onEncoding`.
 */

/** Props for {@link AxisSection}. */
export interface AxisSectionProps {
  /** The chart whose axis this is. */
  chart: ChartSpec;
  /** Which channel: x is "Horizontal axis", y is "Vertical axis". */
  axis: 'x' | 'y';
  /** Proposes the edited encoding; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

/** The section for one axis. */
export function AxisSection({ chart, axis, onEncoding }: AxisSectionProps): JSX.Element {
  void chart;
  void onEncoding;
  return <div data-stub="AxisSection" data-axis={axis} />;
}
