/**
 * The one line an agent reads about how a map's places matched its regions: the counts from core's
 * matcher over the attached map's prepared rows, the places left to fix, and the calls that fix
 * them. Pure.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import type { MatchReport } from '@openstudio/core/geography/types';
import { counted, cut } from '@openstudio/core/geography/wording';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';

/** How many unmatched or ambiguous places the line names before it counts the rest. */
const NAMED_PLACES = 5;

/** `places` quoted and listed, the first few by name and the rest as a count. */
function namedPlaces(places: readonly string[]): string {
  const named = places.slice(0, NAMED_PLACES).map((place) => `“${cut(place, 40)}”`);
  const rest = places.length - named.length;
  return rest > 0 ? `${named.join(', ')} and ${rest} more` : named.join(', ');
}

/** The line for one match report; `report` counts distinct places, not rows. */
export function matchLine(report: MatchReport): string {
  const { matched, unmatched, ambiguous, ignored } = report;
  const total = matched.length + unmatched.length + ambiguous.length;
  const parts = [
    `Matched ${matched.length} of ${counted(total, 'place')}`,
    unmatched.length === 0
      ? '0 not matched'
      : `${unmatched.length} not matched (${namedPlaces(unmatched.map(({ place }) => place))})`,
    ambiguous.length === 0
      ? '0 matching two regions'
      : `${ambiguous.length} matching two regions (${namedPlaces(ambiguous.map(({ place }) => place))})`,
    ...(ignored.length === 0 ? [] : [`${ignored.length} left off the map`]),
  ];
  const fix =
    unmatched.length + ambiguous.length === 0
      ? ''
      : ' Fix them with map.assignRegion, or leave them off with map.ignorePlace.';
  return `${parts.join('; ')}.${fix}`;
}

/**
 * The match line for `project`, which must have its boundaries attached; undefined for a chart,
 * a table or a map that does not match places by `geography.match`.
 */
export function matchSummary(project: StudioProject): string | undefined {
  const map = mapOf(project.spec);
  const match = project.geography?.match;
  if (!map || !match) return undefined;
  return matchLine(matchRegions(map.data, match, featureIndex(map.geo)).report);
}
