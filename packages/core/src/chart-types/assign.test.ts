/** Edge cases for assignment preservation, string keys and refusal precedence. */
import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable, tableSpec } from '../../test/generate/tables-custom';
import { encodingRows } from '../composition';
import revenue from '../evaluation/fixtures/revenue.studio.json';
import type { SupportedSpec } from '../spec-kind';
import { autoAssign, checkAssignment, profileColumns, readAssignment } from './assign';
import { ASSIGNMENT_FIXTURES } from './fixtures.test-support';
import { chartTypeDef } from './registry';
import { suggestChartTypes } from './suggest';
import type { GalleryTypeId, RoleId } from './types';

function definition(id: GalleryTypeId) {
  const def = chartTypeDef(id);
  if (!def) throw new Error(`Missing definition: ${id}`);
  return def;
}

const labels = { field: 'region', type: 'nominal' } as const;

const values = { field: 'amount', type: 'quantitative' } as const;

const group = { field: 'series', type: 'nominal' } as const;

const end = { field: 'end', type: 'quantitative' } as const;

const horizontal: Encoding = { x: values, y: labels };

const vertical: Encoding = { x: labels, y: values };

function chart(mark: ChartSpec['mark'], encoding: Encoding): ChartSpec {
  // Inference needs the original channels before the gallery assigns fields.
  const spec = {
    mark,
    encoding,
    data: dataTable([{ region: 'West', amount: 4, end: 8, series: 'A' }]).rows,
  };
  // Includes incomplete mark/channel pairs that the gallery must classify before validation.
  return spec as ChartSpec;
}

function definitionEdge(id: GalleryTypeId) {
  const def = chartTypeDef(id);
  if (!def) throw new Error(`Missing chart definition: ${id}`);
  return def;
}

// Inference needs the original channels before the gallery assigns fields.
const spec: ChartSpec = {
  mark: 'line',
  encoding: {
    x: { field: 'label', type: 'nominal' },
    y: { field: 'amount', type: 'quantitative' },
  },
  data: dataTable([
    { label: 'West', series: 'A', amount: 1, other: 2 },
    { label: 'East', series: 'B', amount: 3, other: 4 },
  ]).rows,
};

describe('Assignment', () => {
  it('suggests Trips instead of distinct route numbers for a comparison', () => {
    const routes = tableSpec([
      { Route: 7, Neighborhood: 'River Grove', Trips: 1200 },
      { Route: 19, Neighborhood: 'Downtown', Trips: 800 },
    ]);
    expect(autoAssign(definition('bar'), profileColumns(routes), routes.data)).toEqual({
      labels: ['Neighborhood'],
      values: ['Trips'],
    });
  });

  it.each([
    ['Sales', 110, 120, 'Sales'],
    ['Route', 7, 7, 'Route'],
    ['Route', 7.5, 8.5, 'Route'],
    ['Route ID', 7, 8, 'Trips'],
    ['Route length', 110, 120, 'Route length'],
  ] as const)('assigns %s (%s, %s) by heading and values', (heading, a, b, expected) => {
    const routes = tableSpec([
      { Name: 'River Grove', [heading]: a, Trips: 1200 },
      { Name: 'Downtown', [heading]: b, Trips: 800 },
    ]);
    expect(autoAssign(definition('bar'), profileColumns(routes), routes.data)).toEqual({
      labels: ['Name'],
      values: [expected],
    });
  });

  it('keeps the only numeric field even when it looks like an identifier', () => {
    const routes = tableSpec([
      { Name: 'West', Route: 7 },
      { Name: 'East', Route: 8 },
    ]);
    expect(autoAssign(definition('bar'), profileColumns(routes), routes.data)).toEqual({
      labels: ['Name'],
      values: ['Route'],
    });
  });

  it('respects an explicit numeric identifier as the measure', () => {
    const routes = tableSpec([
      { Name: 'West', Route: 7, Trips: 20 },
      { Name: 'East', Route: 8, Trips: 40 },
    ]);
    expect(
      autoAssign(definition('bar'), profileColumns(routes), routes.data, { values: ['Route'] }),
    ).toEqual({
      labels: ['Name'],
      values: ['Route'],
    });
  });

  it('profiles visible columns in data order, excluding identity and row key', () => {
    // Keep these authored columns and their settings when reading the table.
    const spec: SupportedSpec = {
      type: 'table',
      rowKey: 'key',
      fields: { id: { type: 'text', role: 'identity' }, code: { type: 'text' } },
      columns: [{ key: 'place' }],
      // Pasting these cells would change their types or values.
      data: [{ key: 'k', id: 'a', place: 'West', amount: '12', code: '42', day: '2024-01-01' }],
    };
    expect(profileColumns(spec)).toEqual({
      columns: [
        { field: 'place', type: 'text' },
        { field: 'amount', type: 'number' },
        { field: 'code', type: 'text' },
        { field: 'day', type: 'date' },
      ],
      texts: 2,
      numbers: 1,
      dates: 1,
    });
  });
  it('profiles authored summarize output rather than its input', () => {
    const spec = ASSIGNMENT_FIXTURES.find((fixture) => fixture.name === 'authored summarize');
    if (!spec) throw new Error('Missing summarize fixture');
    expect(profileColumns(spec.spec)).toEqual({
      columns: [
        { field: 'region', type: 'text' },
        { field: 'average', type: 'number' },
      ],
      texts: 1,
      numbers: 1,
      dates: 0,
    });
  });
  it('does not throw when an encoding names a field missing from rows', () => {
    expect(profileColumns(chart('line', { x: { field: 'missing', type: 'temporal' } }))).toEqual({
      columns: [
        { field: 'region', type: 'text' },
        { field: 'amount', type: 'number' },
        { field: 'end', type: 'number' },
        { field: 'series', type: 'text' },
      ],
      texts: 2,
      numbers: 2,
      dates: 0,
    });
  });
  it.each(ASSIGNMENT_FIXTURES)('ranks and assigns $name', ({ spec, first, assignment }) => {
    const profile = profileColumns(spec);
    const ranked = suggestChartTypes(profile);
    expect(ranked[0] ?? null).toBe(first);
    expect(first ? autoAssign(definition(first), profile, encodingRows(spec)) : {}).toEqual(
      assignment,
    );
  });
  it.each([
    ['line', { labels: ['year'], values: ['revenue'], groupBy: ['company'] }],
    ['area', { labels: ['year'], values: ['revenue'], groupBy: ['company'] }],
    ['stacked-area', { labels: ['year'], values: ['revenue'], groupBy: ['company'] }],
    ['bar', { labels: ['company'], values: ['revenue'] }],
    ['stacked-bar', { labels: ['company'], values: ['revenue'] }],
    ['grouped-bar', { labels: ['company'], values: ['revenue'] }],
    ['split-bars', { labels: ['company'], values: ['revenue'] }],
    ['lollipop', { labels: ['company'], values: ['revenue'] }],
    ['dot', { labels: ['company'], values: ['revenue'] }],
    ['range', { labels: ['company'], values: ['revenue'] }],
    ['column', { labels: ['company'], values: ['revenue'] }],
    ['stacked-column', { labels: ['year'], values: ['revenue'], groupBy: ['company'] }],
    ['grouped-column', { labels: ['year'], values: ['revenue'], groupBy: ['company'] }],
    ['pie', { labels: ['company'], values: ['revenue'] }],
    ['donut', { labels: ['company'], values: ['revenue'] }],
    ['histogram', { values: ['revenue'] }],
    ['point', { x: ['revenue'] }],
    ['table', {}],
  ] satisfies [GalleryTypeId, object][])('assigns the revenue profile to %s', (id, expected) => {
    const spec = revenue.spec as SupportedSpec;
    expect(autoAssign(definition(id), profileColumns(spec), encodingRows(spec))).toEqual(expected);
  });
  it('keeps compatible roles and drops roles absent from the target type', () => {
    const spec = chart('line', vertical);
    expect(
      autoAssign(definition('bar'), profileColumns(spec), spec.data, {
        labels: ['series'],
        values: ['amount'],
        groupBy: ['region'],
      }),
    ).toEqual({ labels: ['series'], values: ['amount'] });
  });
  it('replaces a kept field of the wrong type and never duplicates a field', () => {
    const spec = chart('line', vertical);
    expect(
      autoAssign(definition('bar'), profileColumns(spec), spec.data, {
        labels: ['amount'],
        values: ['amount'],
      }),
    ).toEqual({ labels: ['region'], values: ['amount'] });
  });
  it('reserves kept Values before assigning an earlier Labels role', () => {
    const spec = chart('line', vertical);
    const profile = {
      columns: [
        { field: 'a', type: 'number' },
        { field: 'b', type: 'number' },
      ],
      numbers: 2,
      texts: 0,
      dates: 0,
    } as const;
    expect(autoAssign(definition('line'), profile, spec.data, { values: ['a'] })).toEqual({
      labels: ['b'],
      values: ['a'],
    });
  });
  it('compares repeated labels as strings before assigning Group by', () => {
    // Pasting these cells would change their types or values.
    const rows = [
      { label: 1, series: 'A', amount: 2 },
      { label: '1', series: 'B', amount: 3 },
    ];
    const profile = {
      columns: [
        { field: 'label', type: 'number' },
        { field: 'series', type: 'text' },
        { field: 'amount', type: 'number' },
      ],
      numbers: 2,
      texts: 1,
      dates: 0,
    } as const;
    expect(
      autoAssign(definition('line'), profile, rows, { labels: ['label'], values: ['amount'] }),
    ).toEqual({ labels: ['label'], values: ['amount'], groupBy: ['series'] });
  });
  it('fills optional Group by only when its first available text field makes pairs unique', () => {
    // Inference needs the original channels before the gallery assigns fields.
    const spec: ChartSpec = {
      mark: 'line',
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
      },
      data: dataTable([
        { date: '2024-01-01', bad: 'A', good: 'X', value: 1 },
        { date: '2024-01-01', bad: 'A', good: 'Y', value: 2 },
      ]).rows,
    };
    expect(autoAssign(definition('line'), profileColumns(spec), spec.data)).toEqual({
      labels: ['date'],
      values: ['value'],
    });
    const unique = { ...spec, data: [spec.data[0], { ...spec.data[1], date: '2024-01-02' }] };
    expect(autoAssign(definition('line'), profileColumns(unique), unique.data)).toEqual({
      labels: ['date'],
      values: ['value'],
    });
  });
});

describe('Bars', () => {
  it.each([
    ['bar', chart('bar', horizontal), { labels: ['region'], values: ['amount'] }],
    [
      'stacked bar',
      chart('bar', { ...horizontal, color: group }),
      { labels: ['region'], values: ['amount'], groupBy: ['series'] },
    ],
    [
      'grouped bar',
      chart('bar', { ...horizontal, x: { ...values, stack: null }, color: group }),
      { labels: ['region'], values: ['amount'], groupBy: ['series'] },
    ],
    [
      'split bars',
      chart('bar', { ...horizontal, column: group }),
      { labels: ['region'], values: ['amount'], groupBy: ['series'] },
    ],
    [
      'lollipop',
      chart('lollipop', { ...horizontal, color: group }),
      { labels: ['region'], values: ['amount'], groupBy: ['series'] },
    ],
    [
      'dot',
      chart('point', { ...horizontal, color: group }),
      { labels: ['region'], values: ['amount'], groupBy: ['series'] },
    ],
    [
      'range',
      chart('range', { ...horizontal, x2: end }),
      { labels: ['region'], values: ['amount'], end: ['end'] },
    ],
    [
      'own color',
      chart('bar', { ...horizontal, color: labels }),
      { labels: ['region'], values: ['amount'] },
    ],
    [
      'detail only',
      chart('bar', { ...horizontal, detail: group }),
      { labels: ['region'], values: ['amount'] },
    ],
  ])('reads %s roles from the authored spec', (_, spec, expected) =>
    expect(readAssignment(spec)).toEqual(expected),
  );
});

describe('Columns', () => {
  it.each([
    ['column', chart('bar', vertical), { labels: ['region'], values: ['amount'] }],
    [
      'stacked column',
      chart('bar', { ...vertical, color: group }),
      { labels: ['region'], values: ['amount'], groupBy: ['series'] },
    ],
    [
      'grouped column',
      chart('bar', { ...vertical, y: { ...values, stack: null }, color: group }),
      { labels: ['region'], values: ['amount'], groupBy: ['series'] },
    ],
  ])('reads %s roles', (_, spec, expected) => expect(readAssignment(spec)).toEqual(expected));
});

describe('Lines and areas', () => {
  it.each(['line', 'area'] as const)('reads %s roles including series', (mark) =>
    expect(
      readAssignment(chart(mark, { ...vertical, y: { ...values, stack: null }, color: group })),
    ).toEqual({
      labels: ['region'],
      values: ['amount'],
      groupBy: ['series'],
    }),
  );
  it('reads stacked area roles', () =>
    expect(
      readAssignment(chart('area', { ...vertical, y: { ...values, stack: 'zero' }, color: group })),
    ).toEqual({ labels: ['region'], values: ['amount'], groupBy: ['series'] }));
});

describe('Parts of a whole', () => {
  it.each(['arc', { type: 'arc', innerRadius: 0.6 }] as const)(
    'reads labels from arc color',
    (mark) =>
      expect(readAssignment(chart(mark, { color: labels, theta: values }))).toEqual({
        labels: ['region'],
        values: ['amount'],
      }),
  );
});

describe('Distribution', () => {
  it('reads histogram values', () =>
    expect(readAssignment(chart('histogram', { x: values }))).toEqual({ values: ['amount'] }));
});

describe('Correlation', () => {
  it('reads scatter axes, size and series', () =>
    expect(
      readAssignment(chart('point', { x: values, y: end, size: values, color: group })),
    ).toEqual({ x: ['amount'], y: ['end'], size: ['amount'], groupBy: ['series'] }));
});

describe('Tables and maps', () => {
  it('returns no roles for a table, map or custom chart', () => {
    expect(readAssignment(tableSpec([]))).toEqual({});
    expect(
      readAssignment(
        /* A real paste refuses empty data before this check runs. */ {
          type: 'map',
          data: [],
          geo: { features: { type: 'FeatureCollection', features: [] } },
          encoding: {},
        },
      ),
    ).toEqual({});
    expect(readAssignment(chart('rect', horizontal))).toEqual({});
  });
});

describe('Assignment refusals', () => {
  const profile = {
    columns: [
      { field: 'Region', type: 'text' },
      { field: 'Sales', type: 'number' },
      { field: 'Profit', type: 'number' },
    ],
    texts: 1,
    numbers: 2,
    dates: 0,
  } as const;
  it.each([
    ['pie', {}, 'groupBy', ['Missing'], 'Pie charts have no Group by.'],
    ['pie', {}, 'values', ['Missing'], 'Missing is not in the data.'],
    ['pie', { labels: ['Missing'] }, 'values', ['Missing'], 'Missing is not in the data.'],
    ['pie', { labels: ['Region'] }, 'values', ['Region'], 'Region is already in Labels.'],
    ['pie', {}, 'values', ['Region'], 'Values takes numeric columns. Region is text.'],
    ['pie', {}, 'values', ['Region', 'Sales'], 'Values takes numeric columns. Region is text.'],
    ['range', {}, 'end', ['Sales', 'Profit'], 'Range plots take one end column.'],
    ['bar', {}, 'values', ['Sales', 'Profit'], 'Bar charts take one Values column.'],
    ['pie', {}, 'labels', [], 'Pie charts need Labels.'],
    ['line', {}, 'groupBy', [], undefined],
    ['pie', { values: ['Sales'] }, 'values', ['Sales'], undefined],
  ] satisfies [GalleryTypeId, object, RoleId, string[], string | undefined][])(
    'checks %s %s %s %s',
    (id, current, role, columns, expected) => {
      expect(checkAssignment(definition(id), current, role, columns, profile)).toBe(expected);
    },
  );
});

describe('Several Values', () => {
  const stacked = chart('line', { ...vertical, color: group });
  const step = {
    id: 'stack',
    owner: 'columns',
    kind: 'stack',
    columns: ['sales', 'profit'],
    key: 'series',
    value: 'amount',
  } as const;

  it('reads the stack columns as Values with no Group by', () => {
    expect(readAssignment(stacked, [{ ...step, columns: [...step.columns] }])).toEqual({
      labels: ['region'],
      values: ['sales', 'profit'],
    });
  });

  it.each([
    ['Data-owned', { ...step, owner: 'data' as const }],
    ['another key', { ...step, key: 'other' }],
    ['another value', { ...step, value: 'other' }],
  ])('keeps the plain reading when the stack is %s', (_, candidate) => {
    expect(readAssignment(stacked, [{ ...candidate, columns: [...candidate.columns] }])).toEqual({
      labels: ['region'],
      values: ['amount'],
      groupBy: ['series'],
    });
  });
});

describe('Assignment edge cases', () => {
  it('profiles fields first seen in later rows and excludes the chart row key', () => {
    expect(
      profileColumns({
        ...spec,
        encoding: { ...spec.encoding, key: { field: 'key', type: 'nominal' } },
        // Pasting these cells would change their types or values.
        data: [
          { key: 'a', label: 'West' },
          { key: 'b', amount: '5' },
        ],
      }),
    ).toEqual({
      columns: [
        { field: 'label', type: 'text' },
        { field: 'amount', type: 'number' },
      ],
      texts: 1,
      numbers: 1,
      dates: 0,
    });
  });

  it('keeps optional roles even without repeats and leaves inputs unchanged', () => {
    const keep = { labels: ['label'], values: ['amount'], groupBy: ['series'] };
    expect(autoAssign(definitionEdge('line'), profileColumns(spec), spec.data, keep)).toEqual(keep);
    expect(keep).toEqual({ labels: ['label'], values: ['amount'], groupBy: ['series'] });
  });

  it('replaces duplicate and missing kept columns before filling required roles', () => {
    expect(
      autoAssign(definitionEdge('point'), profileColumns(spec), spec.data, {
        x: ['amount'],
        y: ['amount'],
        size: ['missing'],
      }),
    ).toEqual({ x: ['amount'], y: ['other'] });
  });

  it('compares Group by values as strings when testing unique pairs', () => {
    // Pasting these cells would change their types or values.
    const rows = [
      { label: 'West', series: 1, amount: 2 },
      { label: 'West', series: '1', amount: 3 },
    ];
    const grouped = { ...spec, fields: { series: { type: 'text' as const } }, data: rows };
    expect(autoAssign(definitionEdge('line'), profileColumns(grouped), rows)).toEqual({
      labels: ['label'],
      values: ['amount'],
    });
  });

  it('distinguishes pairs even when their values contain separators', () => {
    const rows = dataTable([
      { label: 'a|b', series: 'c', amount: 1 },
      { label: 'a', series: 'b|c', amount: 2 },
      { label: 'a', series: 'd', amount: 3 },
    ]).rows;
    expect(
      autoAssign(definitionEdge('line'), profileColumns({ ...spec, data: rows }), rows),
    ).toEqual({
      labels: ['label'],
      values: ['amount'],
      groupBy: ['series'],
    });
  });

  it('does not read category color as a line Group by', () => {
    expect(
      readAssignment({ ...spec, encoding: { ...spec.encoding, color: spec.encoding.x } }),
    ).toEqual({ labels: ['label'], values: ['amount'] });
  });

  it('checks all unknown columns before duplicate roles and all duplicates before types', () => {
    const def = definitionEdge('pie');
    const profile = profileColumns(spec);
    expect([
      checkAssignment(def, { labels: ['label'] }, 'values', ['label', 'missing'], profile),
      checkAssignment(def, { labels: ['label'] }, 'values', ['series', 'label'], profile),
    ]).toEqual(['missing is not in the data.', 'label is already in Labels.']);
  });

  it('keeps the phase one ranking when no question is given', () => {
    expect(suggestChartTypes(profileColumns(spec))).toEqual(['bar', 'column', 'donut']);
  });
});

it('keeps a single regional trend, separates shared dates and compares regions on a common date', () => {
  const profile = {
    columns: [
      { field: 'Date', type: 'date' as const },
      { field: 'Region', type: 'text' as const },
      { field: 'Count', type: 'number' as const },
    ],
    texts: 1,
    dates: 1,
    numbers: 1,
  };
  const rows = [
    { Date: '2024-01-01', Region: 'West', Count: 40 },
    { Date: '2024-02-01', Region: 'West', Count: 50 },
    { Date: '2024-01-01', Region: 'East', Count: 30 },
    { Date: '2024-02-01', Region: 'East', Count: 20 },
  ];
  expect(autoAssign(definition('line'), profile, rows.slice(0, 2))).toEqual({
    labels: ['Date'],
    values: ['Count'],
  });
  expect(autoAssign(definition('line'), profile, rows)).toEqual({
    labels: ['Date'],
    values: ['Count'],
    groupBy: ['Region'],
  });
  const snapshot = [rows[0], rows[2]];
  expect(
    autoAssign(definition('bar'), profile, snapshot, { labels: ['Date'], values: ['Count'] }),
  ).toEqual({ labels: ['Region'], values: ['Count'] });
  expect(suggestChartTypes(profile, undefined, snapshot)).toEqual(['bar', 'column', 'donut']);
});
