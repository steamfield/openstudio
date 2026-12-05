/**
 * What the landing demos read from a project or a pasted table, through core's
 * own code: the import reader the editor's paste box runs, the column types it
 * finds, the chart types core suggests for them, and a chart's title, series
 * and highlight. Changes still go through `runOperation` in studio-demo.ts; this
 * module only reads. Part of the site's one seam to `@openstudio/*`.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { profileColumns } from '@openstudio/core/chart-types/assign';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import { suggestChartTypes } from '@openstudio/core/chart-types/suggest';
import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import { type FieldType, importDelimited } from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { tableProject } from '@openstudio/core/new-chart';
import { highlightOf } from '@openstudio/core/refine/color-controls';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import type { StudioProject } from './studio-demo';

export type { FieldType, GalleryTypeId };

/** One column of a pasted table, with the type the import reader gave it. */
export type ColumnReading = { field: string; type: FieldType };

/** A chart type core suggests, with the name the editor's gallery shows. */
export type Suggestion = { type: GalleryTypeId; name: string };

/** A pasted table as the editor reads it, or the reader's refusal in its own words. */
export type TableReading =
  | { ok: true; project: StudioProject; columns: ColumnReading[]; suggestions: Suggestion[] }
  | { ok: false; message: string };

/**
 * Reads pasted CSV or TSV the way the editor's paste box does: core's
 * delimited reader into a new table project, then the column profile and up to
 * three suggested chart types for it, in core's order. Row ids count up from 1,
 * so the same text always reads to the same project.
 * @throws {Error} Anything other than the import's own refusals, which come back as `ok: false`.
 */
export function readPastedTable(text: string): TableReading {
  let next = 0;
  try {
    const project = tableProject(importDelimited(text, () => `row-${++next}`));
    const profile = profileColumns(project.spec as SupportedSpec);
    const suggestions = suggestChartTypes(profile)
      .slice(0, 3)
      .flatMap((type) => {
        const def = chartTypeDef(type);
        return def ? [{ type, name: def.name }] : [];
      });
    const columns = profile.columns.map(({ field, type }) => ({ field, type }));
    return { ok: true, project, columns, suggestions };
  } catch (cause) {
    if (cause instanceof ProjectFormatError || cause instanceof ImportRefusedError)
      return { ok: false, message: cause.message };
    throw cause;
  }
}

/** The chart inside `project`, or null for a table or map. */
function chartIn(project: StudioProject): ChartSpec | null {
  return chartOf(project.spec as SupportedSpec) ?? null;
}

/** The chart's series, in the order its color field first meets them in the data. Empty without a color field. */
export function seriesNames(project: StudioProject): string[] {
  const chart = chartIn(project);
  const color = chart?.encoding.color;
  if (!chart || !color || !('field' in color) || !color.field) return [];
  const field = color.field;
  const names = (chart.data as Record<string, unknown>[]).map((row) => String(row[field]));
  return [...new Set(names)];
}

/** The text of the chart's title; empty when it has none. */
export function titleOf(project: StudioProject): string {
  const title = project.spec.chrome?.title;
  return typeof title === 'string' ? title : (title?.text ?? '');
}

/** The series the chart highlights; empty when it highlights none. */
export function highlightedSeries(project: StudioProject): string[] {
  const chart = chartIn(project);
  return chart ? highlightOf(chart) : [];
}
