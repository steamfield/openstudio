import type { ReaderObservation, ReaderSelection } from '@opendata-ai/openchart-core';
import type { ObservationComparison } from '@opendata-ai/openchart-engine';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../Preview';
import { Button } from '../../ui';
import { comparisonOf, datumRows, observationsOf } from './observations';

/**
 * Lane g. The observation details under the paper: what the reader previewed or
 * pinned on the chart, with its values and a comparison of two pins. Replaces
 * the prototype's ReaderPanel (ReaderPanel.tsx:14-100) through `observations.ts`.
 *
 * Contract:
 * - A `<section aria-label="Observation details">` under a `line` rule, no card.
 * - Its heading is "Pinned evidence" while anything is pinned, else "Inspect the evidence".
 * - While there are observations, an icon Button `close` named "Close observation
 *   details" calls `onClose`.
 * - An `sr-only` `<output>` carries `selection.announcement`.
 * - With no observations, a caption gives the hint (chart or table/map wording).
 * - Each observation is a two-column `dl` of {@link datumRows}; a comparison line
 *   from {@link comparisonOf}, or the "same declared measure" caption for two pins
 *   without one.
 */

/** Props for {@link ObservationDetails}. */
export interface ObservationDetailsProps {
  /** The observation previewed or pinned on the chart. */
  selection: ReaderSelection;
  /** The document's visualization, for field labels, units and the comparison measure. */
  spec: SupportedSpec;
  /** Clears the pins, from "Close observation details". */
  onClose(): void;
}

const CHART_HINT =
  'Hover to preview. Click or tap to pin up to two observations. Use arrow keys to inspect, Enter to pin, and Escape to close.';
const TABLE_HINT =
  'Click or tap a row or region to pin its current values. Use Close to dismiss. Selection clears when the document changes.';
const NO_COMPARISON = 'Comparison requires the same declared measure and units.';

/** One observation's values as a two-column list of terms and details. */
function ObservationValues({
  item,
  spec,
}: {
  item: ReaderObservation;
  spec: SupportedSpec;
}): JSX.Element {
  return (
    <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
      {[...datumRows(item, spec).entries()].map(([position, row]) => (
        <div key={position} className="contents">
          <dt className="type-label text-ink-2">{row.term}</dt>
          <dd className="type-body m-0 min-w-0 text-ink">{row.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The change between two pins: the absolute change with its unit, then the relative one. */
function ComparisonLine({ comparison }: { comparison: ObservationComparison }): JSX.Element {
  const absolute = comparison.absolute.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return (
    <p className="type-body m-0 text-ink">
      Change:{' '}
      <strong className="type-body-strong">
        {absolute} {comparison.unit}
      </strong>
      {comparison.relative !== undefined && (
        <> · {(comparison.relative * 100).toFixed(1)}% relative change</>
      )}
    </p>
  );
}

/** The observation details under the paper. */
export function ObservationDetails({
  selection,
  spec,
  onClose,
}: ObservationDetailsProps): JSX.Element {
  const observations = observationsOf(selection);
  const comparison = comparisonOf(observations, spec);
  const isChart = !('type' in spec);
  return (
    <section
      aria-label="Observation details"
      className="mx-auto grid w-full min-w-0 max-w-192 gap-3 border-t border-line pt-3"
    >
      <div className="flex min-h-control items-center justify-between gap-2">
        <h2 className="type-heading m-0 text-ink">
          {selection.pinned.length > 0 ? 'Pinned evidence' : 'Inspect the evidence'}
        </h2>
        {observations.length > 0 && (
          <Button
            variant="ghost"
            icon="close"
            aria-label="Close observation details"
            onPress={onClose}
          />
        )}
      </div>
      <output className="sr-only">{selection.announcement}</output>
      {observations.length === 0 && (
        <p className="type-caption m-0 text-muted">{isChart ? CHART_HINT : TABLE_HINT}</p>
      )}
      {observations.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {observations.map((item) => (
            <ObservationValues key={item.observation} item={item} spec={spec} />
          ))}
        </div>
      )}
      {comparison && <ComparisonLine comparison={comparison} />}
      {observations.length === 2 && !comparison && (
        <p className="type-caption m-0 text-muted">{NO_COMPARISON}</p>
      )}
    </section>
  );
}
