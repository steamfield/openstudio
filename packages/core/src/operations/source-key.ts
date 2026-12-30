/** Identify unambiguous category and series corrections across a single grid edit. */
import type { StudioProject } from '../project';
import { renameValues } from '../rename-values';
import { chartOf } from '../spec-kind';

function corrections(before: StudioProject, after: StudioProject, field: string) {
  const replacements = new Map<string, string>();
  const ambiguous = new Set<string>();
  before.source.forEach((row, i) => {
    const old = row[field],
      value = after.source[i][field];
    if (typeof old !== 'string') return;
    if (
      typeof value !== 'string' ||
      !value ||
      old === value ||
      (replacements.has(old) && replacements.get(old) !== value)
    )
      ambiguous.add(old);
    else replacements.set(old, value);
  });
  for (const name of ambiguous) replacements.delete(name);
  return replacements;
}

/** Compare complete source columns so a partial edit leaves a repeated category alone. */
export function followEditedKey(
  before: StudioProject,
  after: StudioProject,
  targets: readonly string[],
): StudioProject {
  const chart = chartOf(before.spec) ?? before.tableSettings?.chart;
  if (!chart) return after;
  const { x, y, color, facet } = chart.encoding;
  const changes = new Map<string, Map<string, string>>();
  for (const channel of [x, y, color, facet]) {
    if (
      !channel ||
      !('field' in channel) ||
      channel.type === 'quantitative' ||
      channel.type === 'temporal' ||
      !targets.includes(channel.field)
    )
      continue;
    const names = corrections(before, after, channel.field);
    if (names.size) changes.set(channel.field, names);
  }
  return renameValues(after, changes);
}
