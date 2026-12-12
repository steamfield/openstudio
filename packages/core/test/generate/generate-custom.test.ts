/** Exact spreadsheet pins and plain imported shapes, without gallery-generated metadata. */
import { expect, it } from 'vitest';
import { ProjectFormatError } from '../../src/errors';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '../../src/geography/types';
import { newProject } from '../../src/project';
import { APP_VERSION } from '../../src/project-format/version';
import { regionMapSpec } from './maps';
import { dataTable, tableSpec } from './tables-custom';

it('pins spreadsheet order, raw CSV formatting, readings and words together', () => {
  expect(
    dataTable(
      [
        { Rate: '4.2%', Place: 'A, B', Unused: 99 },
        { Rate: null, Place: 'C', Unused: 100 },
      ],
      {
        columns: ['Place', 'Rate'],
        roles: { labels: ['Place'], values: ['Rate'] },
        text: { title: 'Rates by place' },
      },
    ),
  ).toEqual({
    kind: 'custom',
    columns: ['Place', 'Rate'],
    rows: [
      { Place: 'A, B', Rate: 4.2 },
      { Place: 'C', Rate: null },
    ],
    csv: 'Place,Rate\n"A, B",4.2%\nC,',
    roles: { labels: ['Place'], values: ['Rate'] },
    text: { title: 'Rates by place', subtitle: '', source: '', note: '', byline: '' },
  });
});

it('infers all spreadsheet columns in first-seen order', () => {
  const table = dataTable([
    { Place: 'A', Rate: 2 },
    { Place: 'B', Extra: 'Final', Rate: 3 },
  ]);
  expect(table).toEqual({
    kind: 'custom',
    columns: ['Place', 'Rate', 'Extra'],
    rows: [
      { Place: 'A', Rate: 2, Extra: null },
      { Place: 'B', Rate: 3, Extra: 'Final' },
    ],
    csv: 'Place,Rate,Extra\nA,2,\nB,3,Final',
    roles: {},
    text: { title: 'What does your data show?', subtitle: '', source: '', note: '', byline: '' },
  });
});

it('passes a spreadsheet with no data through the real importer refusal', () => {
  expect(() => dataTable([], { columns: ['Place', 'Rate'] })).toThrow(
    new ProjectFormatError('Add at least one data row below the headings.'),
  );
});

it('infers plain table columns while keeping rich cells and text exactly as imported', () => {
  const spec = tableSpec([
    { Place: 'A', Trend: [1, 2], Code: '06' },
    { Place: 'B', Rate: 3 },
  ]);
  expect(newProject(spec)).toEqual({
    format: 'openchart-studio',
    version: 2,
    writtenBy: APP_VERSION,
    chartType: 'table',
    spec: {
      type: 'table',
      data: [
        { Place: 'A', Trend: [1, 2], Code: '06' },
        { Place: 'B', Rate: 3 },
      ],
      columns: [{ key: 'Place' }, { key: 'Trend' }, { key: 'Code' }, { key: 'Rate' }],
    },
    source: [
      { Place: 'A', Trend: [1, 2], Code: '06' },
      { Place: 'B', Rate: 3 },
    ],
    sourceKey: undefined,
    sourceFields: undefined,
    sourceColumns: [{ key: 'Place' }, { key: 'Trend' }, { key: 'Code' }, { key: 'Rate' }],
    recipe: [],
  });
});

it('builds the usual unattached Rate map with its region key and no imported identity', () => {
  const project = newProject(regionMapSpec([{ State: 'Texas', Rate: 4.2 }]));
  expect(project).toEqual({
    format: 'openchart-studio',
    version: 2,
    writtenBy: APP_VERSION,
    chartType: 'choropleth',
    spec: {
      type: 'map',
      data: [{ State: 'Texas', Rate: 4.2 }],
      geo: { features: UNATTACHED_TOPOLOGY },
      encoding: {
        key: { field: REGION_KEY_FIELD, type: 'nominal' },
        color: { field: 'Rate', type: 'quantitative' },
      },
    },
    source: [{ State: 'Texas', Rate: 4.2 }],
    sourceKey: undefined,
    sourceFields: undefined,
    sourceColumns: undefined,
    recipe: [],
  });
});
