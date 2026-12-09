/**
 * Adds to a match report the regions each unmatched place most likely meant, for the view that
 * offers them as "Use {region}". Pure, apart from the name sets it keeps per index. Kept out of
 * `matchRegions` because the search costs far more than matching, and only that view reads it.
 */
import { PARENT_SEPARATOR } from './match';
import { nameKey } from './name-key';
import { searchNearMatches } from './near-match-search';
import type { FeatureIndex, GeographyMatch, MatchReport } from './types';

/** Every name and alias each index compares, built once per index. */
const namesOfIndex = new WeakMap<FeatureIndex, ReadonlySet<string>>();

function namesOf(index: FeatureIndex): ReadonlySet<string> {
  const built = namesOfIndex.get(index);
  if (built) return built;
  const names = new Set(index.named().flatMap(({ names: all }) => all));
  namesOfIndex.set(index, names);
  return names;
}

/**
 * A report place split back into the name and parent `matchRegions` read from its two columns.
 * A parent (a state) holds no comma, so the last separator is the one `matchRegions` added; a
 * label without one had an empty cell, and an empty parent gets no near match.
 */
function partsOf(label: string, match: GeographyMatch): { name: string; parent?: string } {
  if (match.columns.length < 2) return { name: label };
  const at = label.lastIndexOf(PARENT_SEPARATOR);
  if (at < 0) return { name: label, parent: '' };
  return { name: label.slice(0, at), parent: label.slice(at + PARENT_SEPARATOR.length) };
}

/**
 * `report` with `near` on each unmatched place that likely meant a region of `index`: up to two
 * region ids, best first, by the rules in `near-match-search.ts`. `taken` lists those of them
 * another row already matched, so the view can say a press would give that region two rows. A
 * place whose name is a real place in one of `others` (the other bundled sets, such as Indiana
 * beside World countries) is no typo and gets none. Returns a new report; `report` is unchanged.
 */
export function withNearMatches(
  report: MatchReport,
  match: GeographyMatch,
  index: FeatureIndex,
  others: readonly FeatureIndex[] = [],
): MatchReport {
  const taken = new Set(report.matched.map(({ featureId }) => featureId));
  const otherNames = others.map(namesOf);
  const unmatched = report.unmatched.map(({ place, rows }) => {
    const parts = partsOf(place, match);
    const real = otherNames.some((names) => names.has(nameKey(parts.name)));
    if (real || parts.parent === '') return { place, rows };
    const near = searchNearMatches(parts.name, index.named(parts.parent));
    if (near.length === 0) return { place, rows };
    const alsoTaken = near.filter((id) => taken.has(id));
    return { place, rows, near, ...(alsoTaken.length ? { taken: alsoTaken } : {}) };
  });
  return { ...report, unmatched };
}
