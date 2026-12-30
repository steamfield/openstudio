/** Identify unambiguous category and series corrections across a single grid edit. */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { StudioProject } from '../project';
import { renameValues } from '../rename-values';
import { chartOf } from '../spec-kind';

function corrections(before: StudioProject, source: DataRow[], field: string) {
  const replacements = new Map<string, string>();
  const ambiguous = new Set<string>();
  before.source.forEach((row, i) => {
    const old = row[field],
      value = source[i][field];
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
  source: DataRow[],
  targets: readonly string[],
  losses: string[],
): StudioProject {
  const chart = chartOf(before.spec) ?? before.tableSettings?.chart;
  if (!chart) return before;
  const { x, y, color, facet } = chart.encoding;
  const changes = new Map<string, Map<string, string>>();
  for (const channel of [x, y, color, facet]) {
    if (
      !channel ||
      !('field' in channel) ||
      channel.type === 'quantitative' ||
      channel.type === 'temporal' ||
      changes.has(channel.field) ||
      !targets.includes(channel.field)
    )
      continue;
    const names = corrections(before, source, channel.field);
    if (names.size) changes.set(channel.field, names);
  }
  if (!changes.size) return before;
  const next = renameValues(before, changes, losses);
  next.recipe = before.recipe.map((step) => {
    if (step.kind !== 'filter') return step;
    const conditions = step.conditions.map((condition) => {
      const names = changes.get(condition.column);
      if (!names) return condition;
      const replace = (value: string) => names.get(value) ?? value;
      if (condition.op === 'oneOf')
        return { ...condition, values: [...new Set(condition.values.map(replace))] };
      if (condition.op === 'equals' || condition.op === 'notEquals')
        return { ...condition, value: replace(condition.value) };
      return condition;
    });
    return { ...step, conditions };
  });
  return next;
}
