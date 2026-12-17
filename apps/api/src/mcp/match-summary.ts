/**
 * The report an agent reads about how a map's places matched its regions: the counts from core's
 * matcher over the attached map's prepared rows, the places left to fix with the regions each
 * likely meant, regions keyed by more than one row, and the calls that fix them. Pure.
 */

import { withheldColumns } from '@openstudio/core/assistant/withheld';
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import {
  attachedGeographyOf,
  coverageSentence,
  type MapCoverage,
  mapDataOf,
} from '@openstudio/core/geography/map-data';
import { duplicateAliases } from '@openstudio/core/geography/match';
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
  coverage?: MapCoverage,
): string {
  const { matched, ambiguous, ignored, duplicates } = report;
  const unmatched = report.unmatched.filter(({ place }) => !isBlank(place));
  const blankRows = report.unmatched
    .filter(({ place }) => isBlank(place))
    .reduce((rows, entry) => rows + entry.rows, 0);
  const total = matched.length + unmatched.length + ambiguous.length;
  const parts: string[] = [];
  if (!coverage) parts.push(`Matched ${matched.length} of ${counted(total, 'place')}`);
  if (unmatched.length)
    parts.push(
      `${groupedCount(unmatched.length)} not matched (${firstFew(
        unmatched.map((entry) => withNear(entry, names)),
        NAMED_UNMATCHED,
      )})`,
    );
  else if (!coverage) parts.push('0 not matched');
  if (ambiguous.length)
    parts.push(
      `${ambiguous.length} matching more than one region (${firstFew(ambiguous.map(withCandidates), NAMED_PLACES)})`,
    );
  else if (!coverage) parts.push('0 matching more than one region');
  if (ignored.length) parts.push(`${ignored.length} left off the map`);
  if (blankRows) parts.push(`${counted(blankRows, 'row')} with no place`);
  const lines = coverage ? [coverageSentence(coverage)] : [];
  const fix =
    unmatched.length + ambiguous.length
      ? ' Fix them with map.assignRegion, or leave them off with map.ignorePlace.'
      : '';
  if (parts.length) lines.push(`${parts.join('; ')}.${fix}`);
  if (duplicates.length) lines.push(duplicateAdvice(report));
  return lines.join('\n');
}

function duplicateAdvice(report: MatchReport): string {
  const aliases = duplicateAliases(report);
  // Name an affected spelling even if many identical-spelling groups precede it.
  const regions = report.duplicates.toSorted(
    (a, b) => Number(aliases.has(b.featureId)) - Number(aliases.has(a.featureId)),
  );
  const places = regions.map(({ featureId, name, rows }) => {
    const spellings = aliases.get(featureId);
    const detail = spellings ? `, ${firstFew(spellings.map(quoted), 3)}` : '';
    return `${cut(name, 40)}: ${rows} rows${detail}`;
  });
  const problem = `${counted(places.length, 'region')} with more than one row (${firstFew(places, NAMED_PLACES)}).`;
  const repair = aliases.size
    ? 'A summary groups different spellings separately. Ask the author to open Visualize → Refine → Match → Several rows, choose Sum or Average, review the spellings and values, then Apply. If unavailable, choose Review rows in Data.'
    : 'Give each region one value with a summary step (data.setSummary).';
  return `${problem} ${repair}`;
}

const duplicateIssue = ({ code }: MapDataIssue) =>
  code === 'duplicate-region' || code === 'several-rows-per-place';

function issueText(issue: MapDataIssue, withheld: ReadonlySet<string>): string {
  return issue.columns.some((column) => withheld.has(column))
    ? 'A map check involves a withheld column. Ask the author to review it in Publish.'
    : cut(issue.message, 240);
}

/** Map checks run on the same attached, prepared rows as the picture, once for all sizes. */
export function matchSummary(project: StudioProject): string | undefined {
  const map = mapOf(project.spec);
  if (!map) return undefined;
  const match = regionKeyMatch(project);
  const geography = attachedGeographyOf(project);
  if (match && !geography) return 'Map checks incomplete. Load the boundaries and try again.';
  const { rows } = withheldColumns(project);
  const { report, issues, coverage } = mapDataOf(project, geography);
  const lines: string[] = [];
  if (match?.columns.some((column) => rows.has(column))) {
    if (coverage) lines.push(coverageSentence(coverage));
    lines.push('Place names are withheld. Ask the author to review Match in Visualize → Refine.');
  } else if (match && report) {
    const index = featureIndex(map.geo);
    const names = new Map(index.features.map(({ id, name }) => [id, name]));
    const details = nearFirstFew(report, match, index);
    const repeated = issues.some(duplicateIssue);
    lines.push(matchLine(repeated ? details : { ...details, duplicates: [] }, names, coverage));
  }
  // The match details above already cover missing names and duplicate regions.
  const remaining = report
    ? issues.filter((issue) => issue.code !== 'partly-matched' && !duplicateIssue(issue))
    : issues;
  lines.push(...remaining.map((issue) => issueText(issue, rows)));
  return lines.length ? lines.join('\n') : undefined;
}
