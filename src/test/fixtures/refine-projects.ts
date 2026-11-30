/** Gallery projects with authored extras to exercise surgical Refine edits. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { GalleryTypeId, ColumnAssignment } from '../../core/chart-types/types';
import { newChartFromText } from '../../core/new-chart';
import { applyOperation } from '../../core/operations/apply';
import { type StudioProject, updateSpec } from '../../core/project';
import { chartOf } from '../../core/spec-kind';
const categoryRows = 'company,region,revenue,profit\nAcme,North,20,5\nBeta,South,30,8\nCore,North,40,12';
const seriesRows = 'year,company,revenue,region\n2023-01-01,Acme,20,North\n2023-01-01,Beta,30,South\n2024-01-01,Acme,25,North\n2024-01-01,Beta,35,South';
/** Builds a gallery chart with settings every setter must preserve, from `rows` (CSV) when given. @throws Error When the build is refused. */
export function refineProject(type: Exclude<GalleryTypeId, 'table'>, rows?: string): StudioProject {
  const series = ['stacked-bar', 'grouped-bar', 'split-bars', 'stacked-column', 'grouped-column', 'line', 'area', 'stacked-area'].includes(type);
  const assignment: ColumnAssignment = series ? { labels: ['year'], values: ['revenue'], groupBy: ['company'] } :
    type === 'histogram' ? {values: ['revenue']} : type === 'point' ? {x: ['revenue'], y: ['profit'], groupBy: ['region']} :
    type === 'range' ? {labels: ['company'], values: ['revenue'], end: ['profit']} : {labels: ['company'], values: ['revenue']};
  const built = applyOperation(newChartFromText(rows ?? (series ? seriesRows : categoryRows)), { name: 'chartType.choose', input: {type, assignment} }, {now: () => 0, newId: () => 'refine-id'});
  if (!built.ok) throw new Error(built.message);
  const chart = chartOf(built.project.spec);
  if (!chart) throw new Error('Expected a chart.');
  const horizontal = ['bar','stacked-bar','grouped-bar','split-bars','lollipop','dot','range'].includes(type);
  const axis = horizontal ? 'x' : 'y';
  const spec: ChartSpec = structuredClone(chart);
  spec.labels = {color: '#333333'};
  spec.legend = {columns: 2};
  spec.seriesStyles = {Other: {opacity: 0.5}};
  const valueChannel = spec.encoding[axis];
  if (valueChannel) valueChannel.axis = {...(typeof valueChannel.axis === 'object' ? valueChannel.axis : {}), labelAngle: -45};
  return updateSpec(built.project, spec);
}
