import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane c. The mark's section, titled `markSectionTitle(chart)` ("Bars",
 * "Lines", ...). Ports ChartControls.tsx:432-474.
 *
 * Contract:
 * - Select "Small multiples": `withNone(fieldOptions(...), 'Single panel')`;
 *   NONE removes `encoding.facet`. Goes out through `onEncoding`.
 * - Area charts also show Select "Area comparison" (`AREA_COMPARISON_OPTIONS`,
 *   `areaComparisonValue` / `withAreaComparison`), through `onEncoding`.
 * `onChange` is for mark settings that are not encoding; none exist yet.
 */

/** Props for {@link MarkSection}. */
export interface MarkSectionProps {
  /** The chart whose marks these are. */
  chart: ChartSpec;
  /** Commits an edit outside the encoding. */
  onChange(spec: ChartSpec): void;
  /** Proposes an encoding change; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

/** The mark section. */
export function MarkSection({ chart, onChange, onEncoding }: MarkSectionProps): JSX.Element {
  void chart;
  void onChange;
  void onEncoding;
  return <div data-stub="MarkSection" />;
}
