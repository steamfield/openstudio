/** Suggestion ranking contract for gallery chart types. */

import type { DataRow, DesignQuestion } from '@opendata-ai/openchart-core';
import { numericSeriesYear } from '../opendata/import-line';
import { autoAssign, comparisonCategory } from './assign';
import { chartTypeDef } from './registry';
import type { ColumnAssignment, ColumnProfile, GalleryTypeId } from './types';

const QUESTION_CANDIDATES: Record<DesignQuestion, readonly GalleryTypeId[]> = {
  comparison: ['bar', 'column', 'grouped-bar', 'dot', 'lollipop'],
  change: ['line', 'area', 'column', 'stacked-area'],
  distribution: ['histogram', 'dot', 'range'],
  composition: ['donut', 'pie', 'stacked-column', 'stacked-bar'],
  relationships: ['point'],
  geography: [],
};

/**
 * Lists up to three fitting types for a question, or the default profile ranking.
 * With rows, categorical displays over 50 distinct labels give way to a table.
 * @throws Never.
 */
export function suggestChartTypes(
  profile: ColumnProfile,
  question?: DesignQuestion,
  rows: readonly DataRow[] = [],
  keep?: ColumnAssignment,
): GalleryTypeId[] {
  // A type change keeps compatible labels. A date elsewhere cannot order a regional axis.
  const x = autoAssign(chartTypeDef('line')!, profile, rows, keep).labels?.[0];
  const xType = profile.columns.find(({ field }) => field === x)?.type;
  // A numeric year orders a grouped trend, unless the author already put other labels on the axis.
  const year = numericSeriesYear(profile.columns, rows);
  const yearSeries = year !== undefined && [undefined, year].includes(keep?.labels?.[0]);
  let suggestions: GalleryTypeId[];
  if (question) {
    const candidates =
      typeof question === 'string' && Object.hasOwn(QUESTION_CANDIDATES, question)
        ? QUESTION_CANDIDATES[question]
        : [];
    suggestions = candidates
      .filter((id) => question !== 'change' || id === 'column' || xType !== 'text')
      .filter((id) => {
        const def = chartTypeDef(id);
        if (!def || def.fits(profile) !== undefined) return false;
        if (!def.roles.some((role) => role.id === 'groupBy' && role.min > 0)) return true;
        const assignment = autoAssign(def, profile, rows, keep);
        return Boolean(assignment.groupBy?.length) || (assignment.values?.length ?? 0) > 1;
      })
      .slice(0, 3);
  } else if (comparisonCategory(profile, rows)) suggestions = ['bar', 'column', 'donut'];
  else if ((xType === 'date' && profile.numbers >= 1) || yearSeries)
    suggestions = ['line', 'area', 'column'];
  else if (profile.texts >= 1 && profile.numbers >= 1) suggestions = ['bar', 'column', 'donut'];
  else if (profile.numbers >= 2) suggestions = ['point', 'histogram'];
  else if (profile.numbers === 1) suggestions = ['histogram'];
  else suggestions = [];
  if (!rows.length) return suggestions;
  // Count the labels this type would actually use, not source rows or unrelated text columns.
  // Authors can still choose every fitting type explicitly in the gallery.
  const readable = suggestions.filter((id) => {
    const def = chartTypeDef(id);
    if (!def) return false;
    const label = autoAssign(def, profile, rows, keep).labels?.[0];
    if (!label || profile.columns.find((column) => column.field === label)?.type !== 'text')
      return true;
    return (
      new Set(
        rows
          .map((row) => row[label])
          .filter((value) => value !== null && value !== undefined && value !== '')
          .map(String),
      ).size <= 50
    );
  });
  return readable.length ? readable : suggestions.length ? ['table'] : [];
}
