/** Gallery projects with authored extras to exercise surgical Refine edits. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { GalleryTypeId, ColumnAssignment } from '../../src/chart-types/types';
import { LOADED_SETS } from './map-geographies';
import { newChartFromText } from '../../src/new-chart';
import { applyOperation } from '../../src/operations/apply';
import { type StudioProject, updateSpec } from '../../src/project';
import { chartOf } from '../../src/spec-kind';
import { dataTable } from '../generate/tables-custom';
const categoryRows = dataTable([
  { "company": "Acme", "region": "North", "revenue": "20", "profit": "5" },
  { "company": "Beta", "region": "South", "revenue": "30", "profit": "8" },
  { "company": "Core", "region": "North", "revenue": "40", "profit": "12" }
]).csv;
const stateRows = dataTable([
  { "state": "Alabama", "rate": "2.9" },
  { "state": "California", "rate": "5.4" },
  { "state": "Georgia", "rate": "3.5" },
  { "state": "Texas", "rate": "4.2" }
]).csv;
const seriesRows = dataTable([
  { "year": "2023-01-01", "company": "Acme", "revenue": "20", "region": "North" },
  { "year": "2023-01-01", "company": "Beta", "revenue": "30", "region": "South" },
  { "year": "2024-01-01", "company": "Acme", "revenue": "25", "region": "North" },
  { "year": "2024-01-01", "company": "Beta", "revenue": "35", "region": "South" }
]).csv;
/** Builds a gallery chart with settings every setter must preserve, from `rows` (CSV) when given. @throws Error When the build is refused. */
export function refineProject(type: Exclude<GalleryTypeId, 'table'>, rows?: string): StudioProject {
  const isMap = type === 'choropleth' || type === 'symbolMap';
  const series = ['stacked-bar', 'grouped-bar', 'split-bars', 'stacked-column', 'grouped-column', 'line', 'area', 'stacked-area'].includes(type);
  const assignment: ColumnAssignment = series ? { labels: ['year'], values: ['revenue'], groupBy: ['company'] } :
    type === 'histogram' ? {values: ['revenue']} : type === 'point' ? {x: ['revenue'], y: ['profit'], groupBy: ['region']} :
    type === 'range' ? {labels: ['company'], values: ['revenue'], end: ['profit']} :
    isMap ? {labels: ['state'], values: ['rate']} : {labels: ['company'], values: ['revenue']};
  const defaultRows = isMap ? stateRows : series ? seriesRows : categoryRows;
  const input = isMap ? {type, assignment, geography: 'us-states'} : {type, assignment};
  const built = applyOperation(newChartFromText(rows ?? defaultRows), { name: 'chartType.choose', input }, {now: () => 0, newId: () => 'refine-id', geography: LOADED_SETS});
  if (!built.ok) throw new Error(built.message);
  const horizontal = ['bar','stacked-bar','grouped-bar','split-bars','lollipop','dot','range'].includes(type);
  // A map has no labels, legend or axes to author, so a map type keeps what the choice built.
  if (isMap) return built.project;
  return withAuthoredExtras(built.project, horizontal ? 'x' : 'y');
}

/** Builds a line with no Group by over one company's rows and the same authored extras. @throws {Error} When the build is refused. */
export function singleLineProject(): StudioProject {
  const rows = seriesRows.split('\n').filter((row, index) => index === 0 || row.split(',')[1] === 'Acme').join('\n');
  const built = applyOperation(newChartFromText(rows), {
    name: 'chartType.choose',
    input: { type: 'line', assignment: { labels: ['year'], values: ['revenue'] } },
  }, { now: () => 0, newId: () => 'refine-id' });
  if (!built.ok) throw new Error(built.message);
  return withAuthoredExtras(built.project, 'y');
}

function withAuthoredExtras(project: StudioProject, axis: 'x' | 'y'): StudioProject {
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart.');
  const spec: ChartSpec = structuredClone(chart);
  spec.labels = {color: '#333333'};
  spec.legend = {columns: 2};
  spec.seriesStyles = {Other: {opacity: 0.5}};
  const valueChannel = spec.encoding[axis];
  if (valueChannel) valueChannel.axis = {...(typeof valueChannel.axis === 'object' ? valueChannel.axis : {}), labelAngle: -45};
  return updateSpec(project, spec);
}
