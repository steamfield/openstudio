/** Preview a single undoable spelling repair and summary against the map's actual recipe. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { fieldType, sameJson } from '@openstudio/core/document';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { duplicateAliases, matchRegions, placeLabel } from '@openstudio/core/geography/match';
import { isUnattached, regionKeyMatch } from '@openstudio/core/geography/predicates';
import type { LoadedGeography, MatchReport } from '@openstudio/core/geography/types';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { preparationProblem } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { dataStepsView } from '@openstudio/core/recipe/data-steps';
import { filterPredicate } from '@openstudio/core/recipe/filter';
import { shippedData } from '@openstudio/core/shipped-data';
import { mapOf } from '@openstudio/core/spec-kind';
import { regionOptions } from './region-options';

interface Repair {
  calls: TypedOperationCall[];
  edits: string[];
}

export type CombinePreview =
  | { refusal: string }
  | (Repair & {
      values: { featureId: string; name: string; value: number }[];
      before: number;
      after: number;
      dropped?: string[];
    });

const CHECK_SOURCE = {
  refusal:
    'The recipe changes which source rows contribute. Check the spellings in Data before combining.',
};

/**
 * Reuse a spelling already matched to the region, preferring its full name even when TX came first.
 * Follow source indexes through filters and sorts. A previous summary can group the same spellings
 * again after refresh. A stack, a filter on the spelling or a filter on summary results can hide
 * which source cells must change.
 */
function spellingRepair(
  project: StudioProject,
  columns: string[],
  report: MatchReport,
): Repair | { refusal: string } {
  const aliases = duplicateAliases(report);
  const calls: TypedOperationCall[] = [];
  if (!aliases.size) return { calls, edits: [] };
  const filters = [];
  const summary = project.recipe.findIndex((step) => step.kind === 'summarize');
  for (const [index, step] of project.recipe.entries()) {
    if (step.kind === 'stack' || step.kind === 'derive') return CHECK_SOURCE;
    if (step.kind !== 'filter') continue;
    if (
      (summary >= 0 && index > summary) ||
      step.conditions.some((condition) => columns.includes(condition.column))
    )
      return CHECK_SOURCE;
    filters.push(filterPredicate(step));
  }
  // A comma inside one cell can make two different pairs of cells print the same place.
  const affected = new Set([...aliases.values()].flat());
  const rows = new Map<string, DataRow>();
  for (const row of project.spec.data) {
    const place = placeLabel(row, columns);
    if (!affected.has(place)) continue;
    const prior = rows.get(place);
    if (prior && columns.some((column) => row[column] !== prior[column]))
      return {
        refusal:
          'Different source cells show the same place name. Check the spellings in Data before combining.',
      };
    rows.set(place, row);
  }
  const replacements = new Map<string, string>();
  for (const { featureId, name } of report.duplicates) {
    const places = aliases.get(featureId);
    if (!places) continue;
    const target = places.includes(name) ? name : places[0];
    for (const from of places) if (from !== target) replacements.set(from, target);
  }
  const edits = new Set<string>();
  const changes = new Map<string, Map<number, string>>();
  for (const [row, source] of project.source.entries()) {
    const from = placeLabel(source, columns);
    const to = replacements.get(from);
    if (to === undefined || !filters.every((keep) => keep(source))) continue;
    const target = rows.get(to);
    if (!target) return CHECK_SOURCE;
    for (const column of columns) {
      const value = target[column];
      if (source[column] === value) continue;
      if (typeof value !== 'string' || typeof source[column] !== 'string') return CHECK_SOURCE;
      const byRow = changes.get(column) ?? new Map<number, string>();
      byRow.set(row, value);
      changes.set(column, byRow);
      edits.add(`Change ${from} to ${to}.`);
    }
  }
  // Each setCells replays the entire recipe. Batch a text column in one pass, preserving
  // intervening cells exactly. Never coerce an imported number, absent cell or empty string.
  for (const [column, byRow] of changes) {
    const format = project.columns?.[column]?.format;
    if ((format?.type ?? fieldType(project.source, column, project.sourceFields)) !== 'text')
      return CHECK_SOURCE;
    const row = Math.min(...byRow.keys());
    const last = Math.max(...byRow.keys());
    const cells = [];
    for (let position = row; position <= last; position++) {
      const value = byRow.get(position) ?? project.source[position][column];
      if (value !== null && (typeof value !== 'string' || !value)) return CHECK_SOURCE;
      cells.push([value ?? '']);
    }
    calls.push({ name: 'data.setCells', input: { start: { row, column }, cells } });
  }
  return { calls, edits: [...edits] };
}

/** The visible prepared fields, and which of those the author already ships. */
function fields(project: StudioProject) {
  const { offerableColumns, columns, getTheData } = shippedData(project);
  return {
    prepared: offerableColumns,
    published: new Set([...columns, ...(getTheData?.columns ?? [])]),
  };
}

/** Return only operations that clear all the affected duplicates and preserve reader columns. */
export function combinePreview(
  project: StudioProject,
  geography: LoadedGeography,
  summary: 'sum' | 'mean',
): CombinePreview {
  const problem = preparationProblem(project);
  if (problem) return { refusal: problem };
  const map = mapOf(project.spec);
  const match = regionKeyMatch(project);
  const color = map?.encoding.color;
  if (!map || !match || map.points || color?.type !== 'quantitative')
    return { refusal: 'Choose a numeric column to color the regions before combining.' };
  if (isUnattached(map.geo.features))
    return { refusal: 'Wait for the map boundaries to load before combining.' };
  const index = featureIndex(geography.geo);
  const { report } = matchRegions(map.data, match, index);
  if (!report.duplicates.length) return { refusal: 'No regions have several rows to combine.' };
  const field = color.field;
  const input = { groupby: match.columns, field, op: summary };
  const prior = dataStepsView(project.recipe).summary;
  if (prior && !sameJson(prior, input))
    return {
      refusal:
        'This would replace the current summary for every place. Review the summary in Data first.',
    };
  const repair = spellingRepair(project, match.columns, report);
  if ('refusal' in repair) return repair;
  const { calls, edits } = repair;
  calls.push({ name: 'data.setSummary', input });
  const result = applyOperations(project, calls, { now: () => 0, newId: () => 'map-summary' });
  if (!result.ok) return { refusal: result.message };
  const next = result.project;
  const stale = preparationProblem(next);
  if (stale) return { refusal: stale };
  const before = fields(project);
  const after = fields(next);
  const removed = [...before.published].filter((name) => !after.published.has(name));
  if (removed.length)
    return {
      refusal: `Combining would remove ${removed.join(', ')} from a reader download. Review the columns in Publish first.`,
    };
  const checked = matchRegions(next.spec.data, match, index);
  if (checked.report.duplicates.length)
    return {
      refusal: 'Several rows would still match the same region. Check the spellings in Data.',
    };
  const rows = new Map(checked.keys.map((key, row) => [key, next.spec.data[row]]));
  const names = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of report.duplicates) {
    if (names.has(name)) repeated.add(name);
    names.add(name);
  }
  const parents = repeated.size
    ? new Map(regionOptions(geography, index).map(({ value, parentCode }) => [value, parentCode]))
    : undefined;
  const values = [];
  for (const { featureId, name: label } of report.duplicates) {
    const parent = parents?.get(featureId);
    const name = repeated.has(label) && parent ? `${label}, ${parent}` : label;
    const value = rows.get(featureId)?.[field];
    if (typeof value !== 'number' || !Number.isFinite(value))
      return {
        refusal: `${name} would still have no numeric value. Review the contributing rows in Data.`,
      };
    values.push({ featureId, name, value });
  }
  const kept = new Set(after.prepared);
  const dropped = before.prepared.filter((name) => !kept.has(name));
  return {
    calls,
    values,
    edits,
    before: map.data.length,
    after: next.spec.data.length,
    ...(dropped.length ? { dropped } : {}),
  };
}
