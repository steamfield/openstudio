/**
 * The line `read_chart` gives a map about its boundaries, read from `project.geography` alone so it
 * needs no set loaded: which set, the columns it matches on, places assigned by hand and places
 * left off. A bundled map's boundaries are not in its file, and the line says so. Pure.
 */
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { cut } from '@openstudio/core/geography/wording';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';

/** How many assignments or left-off places the line names before it counts the rest. */
const NAMED = 5;

const quoted = (place: string) => `“${cut(place, 40)}”`;

/** `items` listed, the first few by name and the rest as a count; "none" when empty. */
function listed(items: readonly string[]): string {
  if (items.length === 0) return 'none';
  const shown = items.slice(0, NAMED);
  const rest = items.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
}

/** The geography line for `project`; undefined for a chart or table, or a map with no geography. */
export function geographySummary(project: StudioProject): string | undefined {
  const { geography } = project;
  if (!mapOf(project.spec) || !geography) return undefined;
  const { source, match } = geography;
  const set =
    source.kind === 'bundled'
      ? `${source.id} (bundled boundaries, not stored in the file)`
      : `boundaries stored in the file${source.name === undefined ? '' : ` (${quoted(source.name)})`}`;
  if (!match) return `Geography: ${set}. Match columns: none.`;
  const { rows } = withheldColumns(project);
  if (match.columns.some((name) => rows.has(name)))
    return `Geography: ${set}. Match columns: ${match.columns.join(', ')}. Place names are withheld.`;
  const assigned = Object.entries(match.assign ?? {}).map(
    ([place, featureId]) => `${quoted(place)} to ${featureId}`,
  );
  return [
    `Geography: ${set}.`,
    `Match columns: ${match.columns.join(', ')}.`,
    `Assigned by hand: ${listed(assigned)}.`,
    `Left off the map: ${listed((match.ignore ?? []).map(quoted))}.`,
  ].join(' ');
}
