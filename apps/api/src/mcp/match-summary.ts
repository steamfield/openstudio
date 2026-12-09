/**
 * The one line an agent reads about how a map's places matched its regions: the counts from core's
 * matcher over the attached map's prepared rows, the places left to fix, regions keyed by more than
 * one row, and the calls that fix them. Pure.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import { regionKeyMatch } from '@openstudio/core/geography/predicates';
import type { MatchReport } from '@openstudio/core/geography/types';
import { counted, cut, orList } from '@openstudio/core/geography/wording';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';

/** How many places or regions a list names before it counts the rest. */
const NAMED_PLACES = 5;

/** How many region ids an ambiguous place names before it counts the rest. */
const NAMED_CANDIDATES = 3;

/** `items` listed, the first `named` as given and the rest as a count. */
function firstFew(items: readonly string[], named: number): string {
  const shown = items.slice(0, named);
  const rest = items.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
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

/** The line for one match report; `report` counts distinct places, not rows. */
export function matchLine(report: MatchReport): string {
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
      : `${unmatched.length} not matched (${firstFew(
          unmatched.map(({ place }) => quoted(place)),
          NAMED_PLACES,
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
  return matchLine(matchRegions(map.data, match, featureIndex(map.geo)).report);
}
