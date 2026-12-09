/**
 * Routes Refine for a map: the sections its type declares in core (`refineOf`), in their order,
 * or the legacy controls for a map made outside the map types.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { RefineSection } from '@openstudio/core/chart-types/types';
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
    default:
      return null;
  }
}

/** A choropleth's Geography, Match and Color sections, or the legacy controls for any other map. */
export function MapRefine({ spec }: MapRefineProps): JSX.Element {
  const { state } = useEditor();
  const { section: marked, mark } = useChangeMark();
  const sections = refineOf(spec);
  if (sections.length === 0) return <LegacyMapRefine spec={spec} />;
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
