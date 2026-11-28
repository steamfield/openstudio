import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane c. Section "Sorting", shown only when an axis is nominal or ordinal. Its
 * meta is "Data order" when every category order is the source order. Ports the
 * category orders at ChartControls.tsx:266-296.
 *
 * Contract: one Select "X category order" / "Y category order" per nominal or
 * ordinal axis (`CATEGORY_ORDER_OPTIONS`, `categoryOrderValue` /
 * `withCategoryOrder`); an authored custom order shows as a disabled option and
 * is kept. Changes go out through `onEncoding`.
 */

/** Props for {@link SortingSection}. */
export interface SortingSectionProps {
  /** The chart whose categories these are. */
  chart: ChartSpec;
  /** Proposes the edited encoding; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

/** The sorting section. */
export function SortingSection({ chart, onEncoding }: SortingSectionProps): JSX.Element {
  void chart;
  void onEncoding;
  return <div data-stub="SortingSection" />;
}
