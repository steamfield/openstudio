import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane c. Section "Labels". Ports ChartControls.tsx:359-431.
 *
 * Contract: line and area charts show Select "Endpoint labels"
 * (`ENDPOINT_LABEL_OPTIONS`, `endpointLabelsValue` / `withEndpointLabels`);
 * every other mark shows Select "Data labels" (`DATA_LABEL_OPTIONS`,
 * `dataLabelsValue` / `withDataLabels`). Both commit through `onChange`.
 */

/** Props for {@link LabelsSection}. */
export interface LabelsSectionProps {
  /** The chart whose labels these are. */
  chart: ChartSpec;
  /** Commits the edited chart. */
  onChange(spec: ChartSpec): void;
}

/** The labels section. */
export function LabelsSection({ chart, onChange }: LabelsSectionProps): JSX.Element {
  void chart;
  void onChange;
  return <div data-stub="LabelsSection" />;
}
