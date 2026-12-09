/**
 * Refine's Symbols section for a symbol map: where symbols stand (coordinates or region centers),
 * which column sizes them and their radius range, one color or a column's colors, shape and
 * opacity, with the coordinate data checks beside the controls they concern. Every control runs
 * `map.setSymbols` and reads its state from the spec on every render. Laid out by the `MapSymbols`
 * board.
 *
 * Not built yet: the section shows its heading only.
 */
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';
import { Section } from '../../../../ui';

/** Props for {@link SymbolsSection}. */
export interface SymbolsSectionProps {
  /** The symbol map being refined. */
  project: StudioProject;
  /** The operations core lists for this section (`map.setSymbols`). */
  operations: readonly OperationName[];
}

/** The Symbols section of a symbol map's Refine tab. */
export function SymbolsSection(_props: SymbolsSectionProps): JSX.Element {
  return <Section title="Symbols">{null}</Section>;
}
