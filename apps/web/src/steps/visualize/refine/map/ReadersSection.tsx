/**
 * Refine's Readers section for a choropleth and a symbol map: what a reader's tooltip lists, the
 * map's keys (a symbol map's size and color keys, a choropleth's legend) and "Let readers zoom".
 * Laid out by the `MapSymbols` board's Readers screen.
 *
 * Not built yet: the section shows its heading and summary only.
 */
import { isSymbolMap } from '@openstudio/core/geography/predicates';
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';
import { Section } from '../../../../ui';

/** Props for {@link ReadersSection}. */
export interface ReadersSectionProps {
  /** The map being refined. */
  project: StudioProject;
  /** The operations core lists for this section (`map.setZoom` until the reader settings exist). */
  operations: readonly OperationName[];
}

/** The Readers section, summarized as the boards write it for each map type. */
export function ReadersSection({ project }: ReadersSectionProps): JSX.Element {
  const meta = isSymbolMap(project.spec) ? 'Tooltips and keys' : 'Tooltips and legend';
  return (
    <Section title="Readers" meta={meta} defaultExpanded={false}>
      {null}
    </Section>
  );
}
