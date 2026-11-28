import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane c. Section "Colors". Ports ChartControls.tsx:323-358.
 *
 * Contract:
 * - Select "Color by": `withNone(fieldOptions(...), 'One color')`; NONE removes
 *   `encoding.color`. Goes out through `onEncoding`.
 * - For a nominal color with at most 20 series, one Field row per series named by
 *   the series, holding ColorField "Color for <series>" (the hex textbox keeps
 *   that name; the swatch is "Color for <series>, #hex"). Values from
 *   `seriesColors`; a committed value is normalized to six lowercase hex digits
 *   and calls `onChange(changeSeriesColor(...))` only when it differs, so one
 *   commit is one undo step.
 */

/** Props for {@link ColorsSection}. */
export interface ColorsSectionProps {
  /** The chart whose colors these are. */
  chart: ChartSpec;
  /** Commits a series color change. */
  onChange(spec: ChartSpec): void;
  /** Proposes a "Color by" change; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

/** The colors section. */
export function ColorsSection({ chart, onChange, onEncoding }: ColorsSectionProps): JSX.Element {
  void chart;
  void onChange;
  void onEncoding;
  return <div data-stub="ColorsSection" />;
}
