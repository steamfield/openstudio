/**
 * What a map's rows say about it against a loaded set: the match report and the data checks.
 * Pure, so Refine's sections and the picker read one answer and it can be tested without a browser.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { profileColumns } from '../chart-types/assign';
import { coordinatesOf } from '../operations/map-coordinates';
import type { StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { readColorScale } from './color-scale';
import { measureValue } from './colored-rows';
import { type FieldTypes, type MapDataIssue, mapDataChecks } from './data-checks';
import { featureIndex } from './feature-index';
import { matchRegions, placeCount } from './match';
import { withNearMatches } from './near-matches';
import { isUnattached, regionKeyMatch } from './predicates';
import { regionsLeftOutOnPurpose } from './projection-gaps';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type FeatureIndex,
  type LoadedGeography,
  type MatchReport,
} from './types';
import { counted, groupedCount } from './wording';

/** Rows before the recipe, names after it and regions with exactly one usable color value. */
export interface MapCoverage {
  sourceRows: number;
  matchedNames: number;
  totalNames: number;
  regionsWithValues: number;
}

/** The same units for a map's Match panel, Publish checks and agent handoff. */
export function coverageSentence(coverage: MapCoverage): string {
  const { sourceRows, matchedNames, totalNames, regionsWithValues } = coverage;
  return `${counted(sourceRows, 'source row')}. ${groupedCount(matchedNames)} of ${counted(totalNames, 'name')} matched. ${counted(regionsWithValues, 'region')} with values.`;
}

/** The boundaries already attached to a map. Never treat the saved placeholder as a loaded set. */
export function attachedGeographyOf(project: StudioProject): LoadedGeography | undefined {
  const geo = mapOf(project.spec)?.geo;
  const source = project.geography?.source;
  if (!geo || !source || isUnattached(geo.features)) return undefined;
  if (source.kind === 'embedded')
    return { name: source.name ?? 'Your boundaries', geo, keyParts: 1 };
  const { id } = source;
  return { id, name: BUNDLED_GEOGRAPHY_NAMES[id], geo, keyParts: id === 'us-counties' ? 2 : 1 };
}

function coverageOf(
  project: StudioProject,
  map: GeoMapSpec,
  { report, keys }: ReturnType<typeof matchRegions>,
): MapCoverage {
  const { matched, places } = placeCount(report);
  const duplicate = new Set(report.duplicates.map(({ featureId }) => featureId));
  const excluded = regionsLeftOutOnPurpose(project.geography, map.geo);
  const color = map.encoding.color;
  let regionsWithValues = 0;
  if (color) {
    keys.forEach((key, index) => {
      if (key === null || duplicate.has(key) || excluded.has(key)) return;
      const value = map.data[index]?.[color.field];
      // OpenChart treats an empty category as data and a blank quantitative cell as missing.
      if (color.type === 'quantitative' ? measureValue(value) !== undefined : value != null)
        regionsWithValues++;
    });
  }
  return {
    sourceRows: project.source.length,
    matchedNames: matched,
    totalNames: places,
    regionsWithValues,
  };
}

/** A map's match report and data checks. */
export interface MapDataReading {
  /** Present only for a static choropleth with a loaded match. */
  coverage?: MapCoverage;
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

interface CachedReading {
  name: string | undefined;
  keyParts: LoadedGeography['keyParts'] | undefined;
  base: MapDataReading;
  suggestions: WeakMap<readonly FeatureIndex[], MapDataReading>;
}

/** The attached and catalog sets share an index even when their geo settings differ. */
const readings = new WeakMap<StudioProject, WeakMap<object, CachedReading>>();
const NO_SET = {};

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
  const index = geography ? featureIndex(geography.geo) : undefined;
  const bySet = readings.get(project) ?? new WeakMap<object, CachedReading>();
  readings.set(project, bySet);
  let cached = bySet.get(index ?? NO_SET);
  if (!cached || cached.name !== geography?.name || cached.keyParts !== geography?.keyParts) {
    cached = {
      name: geography?.name,
      keyParts: geography?.keyParts,
      base: readMapData(project, geography, index),
      suggestions: new WeakMap(),
    };
    bySet.set(index ?? NO_SET, cached);
  }

  // Only the suggestions depend on the other sets. Loading them never rereads a table cell.
  const { base, suggestions } = cached;
  if (!others || !index || !base.report) return base;
  const known = suggestions.get(others);
  if (known) return known;
  const match = regionKeyMatch(project);
  if (!match) return base;
  const reading = { ...base, report: withNearMatches(base.report, match, index, others) };
  suggestions.set(others, reading);
  return reading;
}

/** The checks, coverage and match report shared by every view of this set. */
function readMapData(
  project: StudioProject,
  geography: LoadedGeography | undefined,
  index: FeatureIndex | undefined,
): MapDataReading {
  const map = mapOf(project.spec);
  if (!map) return { report: undefined, issues: [] };
  // A symbol map placed by coordinates keeps its match for a return to regions, unused till then.
  const match = regionKeyMatch(project);
  const issues = mapDataChecks({
    rows: map.data,
    fields: fieldTypesOf(project),
    kind: map.points ? 'symbolMap' : 'choropleth',
    geography:
      geography && index
        ? {
            id: geography.id,
            projection: map.geo.projection,
            name: geography.name,
            index,
            keyParts: geography.keyParts,
          }
        : undefined,
    match,
    measure: measureOf(map),
    playback: !!map.encoding.time,
    midpoint: midpointOf(map),
    coordinates: coordinatesOf(map),
  });
  if (!index || !match || !geography) return { report: undefined, issues };
  const matched = matchRegions(map.data, match, index);
  return {
    report: matched.report,
    issues,
    ...(!map.points && !map.encoding.time && { coverage: coverageOf(project, map, matched) }),
  };
}
