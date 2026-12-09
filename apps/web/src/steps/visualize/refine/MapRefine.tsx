/**
 * Routes Refine for a map: the sections its type declares in core (`refineOf`), in their order,
 * or the legacy controls for a map made outside the map types. A symbol map shows Match only while
 * its symbols stand on regions, since symbols placed by coordinates match no places.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { RefineSection } from '@openstudio/core/chart-types/types';
import { isSymbolMap, keyedOnRegions } from '@openstudio/core/geography/predicates';
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { refineOf } from '@openstudio/core/refine/controls';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { SectionMarkContext } from '../../../ui';
import { useChangeMark } from '../useChangeMark';
import { LegacyMapRefine } from './LegacyMapRefine';
import { ColorSection } from './map/ColorSection';
import { GeographySection } from './map/GeographySection';
import { MatchSection } from './map/MatchSection';
import { ReadersSection } from './map/ReadersSection';
import { SymbolsSection } from './map/SymbolsSection';

/** Props for {@link MapRefine}. */
export interface MapRefineProps {
  /** The map being refined. */
  spec: GeoMapSpec;
}

/** What every map section receives: the project it edits and the operations its type lists. */
interface MapSectionProps {
  project: StudioProject;
  operations: readonly OperationName[];
}

/** The section component for each map Refine section; other sections have none on a map. */
function MapSectionBody({
  section,
  ...props
}: MapSectionProps & { section: RefineSection }): JSX.Element | null {
  switch (section) {
    case 'geography':
      return <GeographySection {...props} />;
    case 'match':
      return <MatchSection {...props} />;
    case 'color':
      return <ColorSection {...props} />;
    case 'symbols':
      return <SymbolsSection {...props} />;
    case 'readers':
      return <ReadersSection {...props} />;
    default:
      return null;
  }
}

/** True for a section the map shows: every one its type declares, but Match on coordinate symbols. */
function isShown(section: RefineSection, spec: GeoMapSpec): boolean {
  return section !== 'match' || !isSymbolMap(spec) || keyedOnRegions(spec);
}

/**
 * A choropleth's Geography, Match, Color and Readers sections, a symbol map's Geography, Match
 * (on regions only), Symbols and Readers, or the legacy controls for any other map.
 */
export function MapRefine({ spec }: MapRefineProps): JSX.Element {
  const { state } = useEditor();
  const { section: marked, mark } = useChangeMark();
  const declared = refineOf(spec);
  if (declared.length === 0) return <LegacyMapRefine spec={spec} />;
  const sections = declared.filter(({ section }) => isShown(section, spec));
  const project = state.history.present;
  return (
    <>
      {sections.map(({ section, operations }) => (
        <SectionMarkContext.Provider key={section} value={marked === section ? mark : null}>
          <MapSectionBody section={section} project={project} operations={operations} />
        </SectionMarkContext.Provider>
      ))}
    </>
  );
}
