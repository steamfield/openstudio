/** The landing energy rows, read through the same importer and operations as the editor. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { ENERGY_ROWS } from '../../../landing/tables';
import { readPastedTable, titleOf } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
import { COLUMN, SHOW_AS_OPTIONS, type ShowAs } from './tables-script';

export function start(): StudioProject {
  const read = readPastedTable(
    [
      `Source\tKind\t2015 share\t${COLUMN}\tChange`,
      ...ENERGY_ROWS.map((r) => [r.source, r.kind, r.share2015, r.share2024, r.change].join('\t')),
    ].join('\n'),
  );
  if (!read.ok) throw new Error(`W11 energy table: ${read.message}`);
  const result = runOperation(
    read.project,
    {
      name: 'chartType.choose',
      input: { type: 'bar', assignment: { labels: ['Source'], values: [COLUMN] } },
    },
    demoContext('tables-start', () => 1000),
  );
  if (!result.ok) throw new Error(`W11 starting bar chart: ${result.message}`);
  const titled = runOperation(
    result.project,
    { name: 'text.set', input: { key: 'title', text: 'World energy shares, 2015 and 2024' } },
    demoContext('tables-title', () => 1000),
  );
  if (!titled.ok) throw new Error(`W11 starting title: ${titled.message}`);
  return titled.project;
}
export function tableOf(project: StudioProject): TableSpec | null {
  return 'type' in project.spec && project.spec.type === 'table'
    ? (project.spec as TableSpec)
    : null;
}
export function showAsOf(project: StudioProject): ShowAs {
  const column = tableOf(project)?.columns.find((c) => c.key === COLUMN);
  if (!column) return 'plain';
  if (column.sparkline) return 'sparkline';
  if (column.bar) return 'bar';
  if (column.delta) return 'delta';
  if (column.heatmap) return 'heatmap';
  if (column.image) return 'image';
  if (column.flag) return 'flag';
  if (column.categoryColors) return 'category';
  return 'plain';
}
/** Core's refusals decide which choices work; chrome only supplies the editor's short hints. */
export function showAsOptions(project: StudioProject) {
  const hints: Partial<Record<ShowAs, string>> = {
    bar: 'Needs numbers',
    heatmap: 'Needs numbers',
    delta: 'Needs numbers',
    sparkline: 'Needs number lists',
    image: 'Needs image links',
    flag: 'Needs country codes',
  };
  return SHOW_AS_OPTIONS.map((option) => {
    const fit = runOperation(
      project,
      {
        name: 'tableColumn.setCellVisualization',
        input: { ref: `column:${COLUMN}`, columnIndex: 3, visualization: option.value },
      },
      demoContext('tables-fit', () => 1000),
    );
    const meta = fit.ok
      ? undefined
      : fit.message === 'This column is empty.'
        ? 'No values'
        : (hints[option.value] ??
          fit.message
            .replace('Colored category needs ', 'Needs ')
            .replace(' or fewer different values.', ' or fewer values'));
    return { ...option, isDisabled: !fit.ok, meta, reason: fit.ok ? undefined : fit.message };
  });
}
export function stillAlt(project: StudioProject): string {
  return `${tableOf(project) ? 'Table' : 'Bar chart'} titled “${titleOf(project)}”`;
}
