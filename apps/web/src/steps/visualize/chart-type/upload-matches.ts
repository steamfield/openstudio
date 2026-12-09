/**
 * How many of the table's places each field of an uploaded set matches, read the way the upload
 * operation will match them (`uploadPlaceColumns` picks the place column per field), so the
 * counts in the dialog are the counts the map gets. Pure.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import { type UploadMapType, uploadPlaceColumns } from '@openstudio/core/operations/map-upload';
import type { StudioProject } from '@openstudio/core/project';
import type {
  IdPropertyCandidate,
  UploadedBoundaries,
  UploadedSet,
} from '@openstudio/geography/uploaded';

/** How a field matches the table: the place column read, and places matched of all places. */
export interface FieldMatch {
  column: string | undefined;
  matched: number;
  places: number;
  /** The first few places the field matches no shape for, in table order. */
  unmatched: string[];
}

/** How many unmatched places a field keeps to name in the dialog. */
const UNMATCHED_SAMPLES = 3;

/** What the dialog reads the table and the upload with. */
export interface MatchInput {
  project: StudioProject;
  type: UploadMapType;
  boundaries: UploadedBoundaries;
}

/** How `property` of `set` matches the table's places. */
export function fieldMatch(input: MatchInput, set: UploadedSet, property: string): FieldMatch {
  const { project, type, boundaries } = input;
  const geo = {
    features: boundaries.features,
    idField: property,
    ...(set.objectKey === undefined ? {} : { objectKey: set.objectKey }),
  };
  const [column] = uploadPlaceColumns(project, type, geo);
  if (column === undefined) return { column, matched: 0, places: 0, unmatched: [] };
  const rows = columnInputSpec(project).data;
  const { report } = matchRegions(rows, { columns: [column] }, featureIndex(geo));
  const places = report.matched.length + report.unmatched.length + report.ambiguous.length;
  const unmatched = report.unmatched.slice(0, UNMATCHED_SAMPLES).map(({ place }) => place);
  return { column, matched: report.matched.length, places, unmatched };
}

/** Each usable field's match, by property; a field every shape shares is left out. */
export function fieldMatches(input: MatchInput, set: UploadedSet): Map<string, FieldMatch> {
  return new Map(
    set.candidates
      .filter(({ constant }) => !constant)
      .map(({ property }) => [property, fieldMatch(input, set, property)]),
  );
}

/** The field to preselect: the one matching the most places, the list's first on a tie. */
export function bestField(
  candidates: readonly IdPropertyCandidate[],
  matches: ReadonlyMap<string, FieldMatch>,
): string | undefined {
  let best: { property: string; matched: number } | undefined;
  for (const { property, constant } of candidates) {
    if (constant) continue;
    const matched = matches.get(property)?.matched ?? 0;
    if (!best || matched > best.matched) best = { property, matched };
  }
  return best?.property;
}
