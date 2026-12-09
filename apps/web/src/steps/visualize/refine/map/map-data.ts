/**
 * What a map's rows say about it against a loaded set: the match report and the data checks.
 * Pure, so Refine's sections and the picker read one answer and it can be tested without a browser.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { profileColumns } from '@openstudio/core/chart-types/assign';
import { readColorScale } from '@openstudio/core/geography/color-scale';
import {
  type FieldTypes,
  type MapDataIssue,
  mapDataChecks,
} from '@openstudio/core/geography/data-checks';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import { withNearMatches } from '@openstudio/core/geography/near-matches';
import { regionKeyMatch } from '@openstudio/core/geography/predicates';
import type { FeatureIndex, LoadedGeography, MatchReport } from '@openstudio/core/geography/types';
import { coordinatesOf } from '@openstudio/core/operations/map-coordinates';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';

/** A map's match report and data checks. */
export interface MapDataReading {
  /** What matching the prepared rows found; undefined until a set has loaded and the map has a match. */
  report: MatchReport | undefined;
  /** The data checks for the prepared rows, in the order the table shows them; `[]` for none. */
  issues: MapDataIssue[];
}

/** The value column the data checks read: a choropleth's color field, a symbol map's size field. */
function measureOf(map: GeoMapSpec): string | undefined {
  return map.points ? map.points.size?.field : map.encoding.color?.field;
}

/** The diverging midpoint of a choropleth's color scale, when it has one. */
function midpointOf(map: GeoMapSpec): number | undefined {
  const model = readColorScale(map);
  return model && 'midpoint' in model ? model.midpoint : undefined;
}

/** The columns the map's rows show an author, with the type each is read as. */
function fieldTypesOf(project: StudioProject): FieldTypes {
  return Object.fromEntries(
    profileColumns(project.spec).columns.map(({ field, type }) => [field, type]),
  );
}

/** Readings already worked out, per project, then loaded set (`NO_SET` for none), then others. */
const readings = new WeakMap<StudioProject, WeakMap<object, WeakMap<object, MapDataReading>>>();
const NO_SET = {};
/** The others key while the other sets' names load: the report has no near matches yet. */
const NO_OTHERS: readonly FeatureIndex[] = [];

/**
 * The match report and data checks for `project`'s map against `geography`, the set it names once
 * loaded, worked out once per project and set: Refine's Match and Color sections both read it on
 * every press, and a match over thousands of places is too slow to run twice. Matching reads the prepared rows, so it agrees with what the map draws. Without a set
 * there is no report and only the checks that need none run; a project that is not a map has
 * neither. Other sets are not passed to the checks, so `other-geography` never fires here.
 * `others` are the other bundled sets' names indexes, which near matches need; without them the
 * report has none yet.
 * @throws {Error} When OpenChart cannot run the map's authored transforms, from `profileColumns`.
 * The matcher and the checks never throw for any table, so a throw from them is a bug and is left
 * to reach the error boundary.
 */
export function mapDataOf(
  project: StudioProject,
  geography: LoadedGeography | undefined,
  others?: readonly FeatureIndex[],
): MapDataReading {
  const bySet = readings.get(project) ?? new WeakMap();
  readings.set(project, bySet);
  const byOthers = bySet.get(geography ?? NO_SET) ?? new WeakMap<object, MapDataReading>();
  bySet.set(geography ?? NO_SET, byOthers);
  const known = byOthers.get(others ?? NO_OTHERS);
  if (known) return known;
  const reading = readMapData(project, geography, others);
  byOthers.set(others ?? NO_OTHERS, reading);
  return reading;
}

/** {@link mapDataOf} worked out afresh. */
function readMapData(
  project: StudioProject,
  geography: LoadedGeography | undefined,
  others: readonly FeatureIndex[] | undefined,
): MapDataReading {
  const map = mapOf(project.spec);
  if (!map) return { report: undefined, issues: [] };
  // A symbol map placed by coordinates keeps its match for a return to regions, unused till then.
  const match = regionKeyMatch(project);
  const index = geography ? featureIndex(geography.geo) : undefined;
  const issues = mapDataChecks({
    rows: map.data,
    fields: fieldTypesOf(project),
    kind: map.points ? 'symbolMap' : 'choropleth',
    geography:
      geography && index
        ? { name: geography.name, index, keyParts: geography.keyParts }
        : undefined,
    match,
    measure: measureOf(map),
    midpoint: midpointOf(map),
    coordinates: coordinatesOf(map),
  });
  const matched = index && match ? matchRegions(map.data, match, index).report : undefined;
  const report =
    matched && index && match && others ? withNearMatches(matched, match, index, others) : matched;
  return { report, issues };
}
