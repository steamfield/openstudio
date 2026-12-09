/**
 * The one line an agent reads about how a map's places matched its regions: the counts from core's
 * matcher over the attached map's prepared rows, the places left to fix with the regions each
 * likely meant, regions keyed by more than one row, and the calls that fix them. Pure.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import { withNearMatches } from '@openstudio/core/geography/near-matches';
import { regionKeyMatch } from '@openstudio/core/geography/predicates';
import { regionWithId } from '@openstudio/core/geography/region-lookup';
import type { FeatureIndex, GeographyMatch, MatchReport } from '@openstudio/core/geography/types';
import { counted, cut, groupedCount, orList } from '@openstudio/core/geography/wording';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';

/** How many places or regions a list names before it counts the rest. */
const NAMED_PLACES = 5;

/** How many unmatched places the line names, each with its near matches, before it counts the rest. */
const NAMED_UNMATCHED = 20;

/** How many region ids an ambiguous place names before it counts the rest. */
const NAMED_CANDIDATES = 3;

/** `items` listed, the first `named` as given and the rest as a count. */
function firstFew(items: readonly string[], named: number): string {
  const shown = items.slice(0, named);
  const rest = items.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${groupedCount(rest)} more` : shown.join(', ');
}

const quoted = (place: string) => `“${cut(place, 40)}”`;

/** An ambiguous place with the first few region ids it could be. */
function withCandidates({ place, candidates }: MatchReport['ambiguous'][number]): string {
  const ids =
    candidates.length > NAMED_CANDIDATES
      ? firstFew(candidates, NAMED_CANDIDATES)
      : orList(candidates);
  return `${quoted(place)} (${ids})`;
}

/** The empty place a row gets when every match column is blank; counted apart, never named. */
const isBlank = (place: string) => place.trim() === '';

/** An unmatched place with the regions it likely meant, by name and id, when it has any. */
function withNear(
  { place, near = [] }: MatchReport['unmatched'][number],
  names: ReadonlyMap<string, string>,
): string {
  if (near.length === 0) return quoted(place);
  const regions = near.map((id) => regionWithId({ id, name: names.get(id) ?? id }));
  return `${quoted(place)} (maybe ${orList(regions)})`;
}

/**
 * `report` with near matches on the unmatched places the line names. Only those are searched:
 * the search costs far more than matching, and a county table can leave thousands unmatched.
 */
function nearFirstFew(report: MatchReport, match: GeographyMatch, index: FeatureIndex) {
  const unmatched = report.unmatched.filter(({ place }) => !isBlank(place));
  const named = withNearMatches(
    { ...report, unmatched: unmatched.slice(0, NAMED_UNMATCHED) },
    match,
    index,
  ).unmatched;
  const blank = report.unmatched.filter(({ place }) => isBlank(place));
  return { ...report, unmatched: [...named, ...unmatched.slice(NAMED_UNMATCHED), ...blank] };
}

/**
 * The line for one match report; `report` counts distinct places, not rows. `names` gives the
 * region names its near matches are shown with.
 */
export function matchLine(
  report: MatchReport,
  names: ReadonlyMap<string, string> = new Map(),
): string {
  const { matched, ambiguous, ignored, duplicates } = report;
  const unmatched = report.unmatched.filter(({ place }) => !isBlank(place));
  const blankRows = report.unmatched
    .filter(({ place }) => isBlank(place))
    .reduce((rows, entry) => rows + entry.rows, 0);
  const total = matched.length + unmatched.length + ambiguous.length;
  const parts = [
    `Matched ${matched.length} of ${counted(total, 'place')}`,
    unmatched.length === 0
      ? '0 not matched'
      : `${groupedCount(unmatched.length)} not matched (${firstFew(
          unmatched.map((entry) => withNear(entry, names)),
          NAMED_UNMATCHED,
        )})`,
    ambiguous.length === 0
      ? '0 matching more than one region'
      : `${ambiguous.length} matching more than one region (${firstFew(ambiguous.map(withCandidates), NAMED_PLACES)})`,
    ...(ignored.length === 0 ? [] : [`${ignored.length} left off the map`]),
    ...(blankRows === 0 ? [] : [`${counted(blankRows, 'row')} with no place`]),
    ...(duplicates.length === 0
      ? []
      : [
          `${counted(duplicates.length, 'region')} with more than one row (${firstFew(
            duplicates.map(({ name, rows }) => `${cut(name, 40)}: ${rows} rows`),
            NAMED_PLACES,
          )})`,
        ]),
  ];
  const fixes = [
    ...(unmatched.length + ambiguous.length === 0
      ? []
      : ['Fix them with map.assignRegion, or leave them off with map.ignorePlace.']),
    ...(duplicates.length === 0
      ? []
      : ['Give each region one value with a summary step (data.setSummary).']),
  ];
  return [`${parts.join('; ')}.`, ...fixes].join(' ');
}

/**
 * The match line for `project`, which must have its boundaries attached; undefined for a chart,
 * a table or a map that does not match places by `geography.match`.
 */
export function matchSummary(project: StudioProject): string | undefined {
  const map = mapOf(project.spec);
  const match = regionKeyMatch(project);
  if (!map || !match) return undefined;
  const index = featureIndex(map.geo);
  const { report } = matchRegions(map.data, match, index);
  const names = new Map(index.features.map(({ id, name }) => [id, name]));
  return matchLine(nearFirstFew(report, match, index), names);
}
