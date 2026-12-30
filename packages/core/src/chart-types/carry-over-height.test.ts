import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { LOADED_SETS } from '../../test/fixtures/map-geographies';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { chartProject } from '../../test/generate/charts';
import { dataTable } from '../../test/generate/tables-custom';
import { rankingTable } from '../../test/generate/tables-series';
import type { OperationCall } from '../operations/types';
import type { StudioProject } from '../project';
import { carryOver } from './carry-over';

const context = { now: () => 0, newId: () => 'height-test', geography: LOADED_SETS };
/** The shared apply with the loaded map sets and this file's id. */
function apply(project: StudioProject, call: OperationCall) {
  return applyOk(project, call.name, call.input, context);
}

test('a table remembers chart height and still resets map height to Auto', () => {
  let auto = chartProject('bar', {
    table: rankingTable({ entityNames: ['Alabama', 'California'] }),
    refine: 0,
  });
  const set = apply(auto, { name: 'layout.setHeight', input: { height: 600 } });
  expect(set.label).toBe('Set chart height');
  expect(set.project.spec).toEqual({ ...auto.spec, height: 600 });
  let saved = set.project;
  let height: number | undefined = 600;
  for (const [type, label] of [
    ['line', 'Line'],
    ['choropleth', 'Choropleth map'],
    ['symbolMap', 'Symbol map'],
    ['bar', 'Bar'],
    ['table', 'Table'],
    ['line', 'Line'],
    ['choropleth', 'Choropleth map'],
    ['table', 'Table'],
    ['choropleth', 'Choropleth map'],
  ]) {
    const call = { name: 'chartType.choose', input: { type, geography: 'us-states' } } as const;
    const expected = apply(auto, call);
    const next = apply(saved, call);
    if (type === 'table' && saved.chartType === 'choropleth') height = undefined;
    expect(next.label).toBe(`Change chart type to ${label}`);
    expect(next.project.spec).toEqual({
      ...expected.project.spec,
      ...(type === 'table' || height === undefined ? {} : { height }),
    });
    auto = expected.project;
    saved = next.project;
  }
});

test('Auto chart carry-over stays byte identical with its document settings', () => {
  // Inference needs the original channels before the gallery assigns fields.
  const next: ChartSpec = {
    mark: 'line',
    data: dataTable([{ x: 'A', y: 1 }]).rows,
    encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
  };
  const previous: ChartSpec = { ...next, mark: 'bar', chromeLayout: 'grow', responsive: false };
  expect(JSON.stringify(carryOver(previous, next))).toBe(
    JSON.stringify({ ...next, chromeLayout: 'grow', responsive: false }),
  );
});
