/**
 * The hook Refine's map sections and the picker read a map's match report, data checks, loaded set
 * and load status through. It follows the editor's boundary store, so it re-reads when the map's
 * set finishes loading or fails, and rematches only when the project or the loaded set changes. The
 * report's near matches arrive once the other sets' names have loaded (`other-sets.ts`).
 */
import {
  attachedGeographyOf,
  type MapDataReading,
  mapDataOf,
} from '@openstudio/core/geography/map-data';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';
import { useMemo, useSyncExternalStore } from 'react';
import {
  type BoundaryStatus,
  boundaryStatus,
  loadedGeography,
  onBoundaryNoticeChanged,
} from '../../../../charts/geography';
import { onOtherSetsLoaded, otherSets } from './other-sets';

/** What {@link useMapData} returns. */
export interface MapData extends MapDataReading {
  /** The bundled set the map names, once it has loaded, or the uploaded boundaries it draws. */
  geography: LoadedGeography | undefined;
  /** Where that set stands, as the canvas notice reads it; `ready` for a map that names no bundled set. */
  status: BoundaryStatus;
}

/** The bundled set `project` names, attached or not. */
function bundledSetOf(project: StudioProject): BundledGeographyId | undefined {
  const source = project.geography?.source;
  return source?.kind === 'bundled' ? source.id : undefined;
}

/**
 * `project`'s match report and data checks against its set, bundled or uploaded, with the set and
 * its status.
 * @throws {Error} From {@link mapDataOf}, when the map's authored transforms cannot run, or when the
 * matcher or a check throws, which is a bug left to reach the error boundary.
 */
export function useMapData(project: StudioProject): MapData {
  const id = bundledSetOf(project);
  const status = useSyncExternalStore(onBoundaryNoticeChanged, () =>
    id === undefined ? 'ready' : boundaryStatus(id),
  );
  const bundled = useSyncExternalStore(onBoundaryNoticeChanged, () =>
    id === undefined ? undefined : loadedGeography(id),
  );
  const geography = useMemo(
    () => (id === undefined ? attachedGeographyOf(project) : bundled),
    [id, project, bundled],
  );
  const others = useSyncExternalStore(onOtherSetsLoaded, () =>
    id === undefined ? undefined : otherSets(id),
  );
  const reading = useMemo(
    () => mapDataOf(project, geography, others),
    [project, geography, others],
  );
  return { ...reading, geography, status };
}
