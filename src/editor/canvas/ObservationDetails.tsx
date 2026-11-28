import type { ReaderSelection } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../Preview';
import { ReaderPanel } from '../../ReaderPanel';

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
 *
 * Interim: the legacy ReaderPanel inside `data-legacy`.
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

/** The observation details under the paper. */
export function ObservationDetails({
  selection,
  spec,
  onClose,
}: ObservationDetailsProps): JSX.Element {
  return (
    <div data-legacy>
      <ReaderPanel selection={selection} spec={spec} onClose={onClose} />
    </div>
  );
}
