/**
 * Reading a demo chart's series from its project: the names its color field
 * takes, and which of them the chart highlights. The refine and annotate
 * demos both show these in their fields.
 */
import type { StudioProject } from '../../lib/studio-demo';

/** The chart's series, in the order its data first names them; none for a chart without a color field. */
export function seriesOf(project: StudioProject): string[] {
  const spec = project.spec;
  if (!('encoding' in spec)) return [];
  const color = spec.encoding.color;
  const field = color && 'field' in color ? color.field : undefined;
  if (!field) return [];
  const names = spec.data.map((row) => String((row as Record<string, unknown>)[field]));
  return [...new Set(names)];
}

/** The series the chart highlights now. */
export function highlightOf(project: StudioProject): string[] {
  const spec = project.spec;
  if (!('encoding' in spec)) return [];
  const color = spec.encoding.color;
  const highlight = color && 'highlight' in color ? color.highlight : undefined;
  return typeof highlight === 'string' ? [highlight] : (highlight ?? []);
}
