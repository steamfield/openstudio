/**
 * Refine's Symbols section for a symbol map: where symbols stand (coordinates or region centers),
 * which column sizes them and their radius range, one color or a column's colors, shape and
 * opacity, with the coordinate data checks beside the controls they concern. Every control runs
 * `map.setSymbols` through `useMapPress` (placing on regions waits for the boundaries) and reads
 * its state from the spec on every render. Laid out by the `MapSymbols` board.
 */
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { Section } from '../../../../ui';
import { useMapPress } from './match/use-map-press';
import { SymbolChecks } from './SymbolChecks';
import { SymbolColorFields } from './SymbolColorFields';
import { SymbolPlaceFields } from './SymbolPlaceFields';
import { SymbolSizeFields } from './SymbolSizeFields';
import { SymbolStyleFields } from './SymbolStyleFields';
import { readSymbols, symbolsSummary } from './symbol-reading';
import { useMapData } from './use-map-data';

/** Props for {@link SymbolsSection}. */
export interface SymbolsSectionProps {
  /** The symbol map being refined. */
  project: StudioProject;
  /** The operations core lists for this section (`map.setSymbols`). */
  operations: readonly OperationName[];
}

/** Checks after which no symbol is drawn, so the head reads Not placed. */
const UNPLACED: ReadonlySet<string> = new Set(['coordinates-swapped', 'no-coordinates']);

/** The Symbols section of a symbol map's Refine tab. */
export function SymbolsSection({ project }: SymbolsSectionProps): JSX.Element {
  const { issues } = useMapData(project);
  const mapPress = useMapPress();
  const map = mapOf(project.spec);
  if (!map) return <Section title="Symbols">{null}</Section>;
  const reading = readSymbols(map);
  const blocked = issues.some(
    ({ code, severity }) =>
      UNPLACED.has(code) || (code === 'coordinates-missing' && severity === 'blocks'),
  );
  return (
    <Section title="Symbols" meta={symbolsSummary(reading, !blocked)}>
      <SymbolPlaceFields map={map} reading={reading} mapPress={mapPress} />
      <SymbolChecks issues={issues} reading={reading} mapPress={mapPress} />
      <SymbolSizeFields map={map} reading={reading} mapPress={mapPress} />
      <SymbolColorFields map={map} reading={reading} mapPress={mapPress} />
      <SymbolStyleFields reading={reading} mapPress={mapPress} />
    </Section>
  );
}
