/** The project a link's spec opens as, and the documents a link may not hold. */
import { compileChart } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import vectors from '../../test/fixtures/chart-links.json';
import { US_STATES } from '../../test/fixtures/map-geographies';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { regionMapSpec } from '../../test/generate/maps';
import { tableSpec } from '../../test/generate/tables-custom';
import { profileColumns } from '../chart-types/assign';
import { suggestChartTypes } from '../chart-types/suggest';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import { newChartFromText } from '../new-chart';
import { newProject, parseProject, serializeProject } from '../project';
import { chartOf } from '../spec-kind';
import { ChartLinkError } from './errors';
import { linkedChart } from './linked-chart';

const NOT_JSON = new ChartLinkError('json', 'This link does not hold a chart in JSON.');
const WRAPPED = new ProjectFormatError(
  'Links hold a single OpenChart spec. Import this file from New chart instead.',
);
const OTHER_GRAPHIC = new ProjectFormatError(
  'Studio edits single charts, tables and maps. This link holds a different kind of OpenChart graphic.',
);

const barChart = JSON.parse(vectors[0].text) as Record<string, unknown>;
const rows = [
  { country: 'Japan', value: 84.7 },
  { country: 'Brazil', value: 75.8 },
];

/** The error `read` throws for `text`; fails the test when it accepts the text. */
function refusalOf(read: (text: string) => unknown, text: string): Error {
  try {
    read(text);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('The text was accepted.');
}

/** What a caller can tell apart about a refusal. */
function kindOf(error: Error) {
  return {
    type: error.constructor,
    message: error.message,
    reason: error instanceof ChartLinkError ? error.reason : undefined,
  };
}

describe('opening the spec a link carries', () => {
  const map = regionMapSpec(
    [
      { State: '06', Rate: 5.4 },
      { State: '48', Rate: 4.2 },
    ],
    { geo: US_STATES.geo, key: 'State' },
  );

  it.each([
    ['chart', 'bar', barChart],
    ['table', 'table', tableSpec(rows)],
    ['map', 'map', map],
  ])('opens a %s as the project importing it gives', (_name, chartType, spec) => {
    const text = JSON.stringify(spec);

    const project = linkedChart(text);

    expect(project).toMatchObject({ chartType, spec, recipe: [] });
    expect(project).toEqual(newChartFromText(text));
  });
});

describe('years in a link', () => {
  const data = [
    { year: 2020, sales: 9, cost: 5, tax: 1 },
    { year: 2021, sales: 12, cost: 7, tax: 2 },
  ];

  it('keeps the time suggestions after a year edit and draws Line after reopening', () => {
    const text = JSON.stringify(tableSpec(data));
    const table = linkedChart(text);
    expect(newChartFromText(text).spec).toEqual(tableSpec(data));
    expect(suggestChartTypes(profileColumns(table.spec))).toEqual(['line', 'area', 'column']);

    // Editing rebuilds the spec from the source, which must still know how to read a year.
    const edited = applyOk(table, 'data.setCells', {
      start: { row: 1, column: 'year' },
      cells: [['2024']],
    }).project;
    expect(edited.chartType).toBe('table');
    expect(edited.spec.data).toEqual([
      { year: '2020', sales: 9, cost: 5, tax: 1 },
      { year: '2024', sales: 12, cost: 7, tax: 2 },
    ]);
    expect(suggestChartTypes(profileColumns(edited.spec))).toEqual(['line', 'area', 'column']);

    const reopened = parseProject(serializeProject(edited));
    expect(reopened).toEqual(edited);
    const line = chartOf(applyOk(reopened, 'chartType.choose', { type: 'line' }).project.spec);
    if (!line) throw new Error('Expected a chart');
    expect(line.data).toEqual(edited.spec.data);
    expect(line.encoding).toEqual({
      x: { field: 'year', type: 'temporal' },
      y: { field: 'sales', type: 'quantitative' },
    });
    const drawing = compileChart(structuredClone(line), { width: 640, height: 480 });
    expect(drawing.marks.map((mark) => mark.type)).toEqual(['line']);
  });

  it('keeps a chart’s quantitative year axis as authored', () => {
    const chart = {
      mark: 'point',
      data,
      encoding: {
        x: { field: 'year', type: 'quantitative' },
        y: { field: 'sales', type: 'quantitative' },
      },
    };
    expect(linkedChart(JSON.stringify(chart)).spec).toEqual(chart);
  });
});

describe('refusing what a link may not hold', () => {
  it('keeps the original error as the cause of a refusal', () => {
    const cutShort = refusalOf(linkedChart, vectors[0].text.slice(0, -1));
    const layers = refusalOf(linkedChart, JSON.stringify({ layer: [barChart, barChart] }));

    expect(cutShort.cause).toBeInstanceOf(SyntaxError);
    expect(layers.cause).toBeInstanceOf(ProjectFormatError);
  });

  it.each([
    ['text', 'Life expectancy'],
    ['JSON cut short', vectors[0].text.slice(0, -1)],
    ['a CSV', 'country,value\nJapan,84.7'],
    ['a number', '42'],
    ['a list', JSON.stringify([barChart])],
    ['null', 'null'],
  ])('refuses %s as not a chart in JSON', (_name, text) => {
    expect(kindOf(refusalOf(linkedChart, text))).toEqual(kindOf(NOT_JSON));
  });

  it.each([
    ['a Studio project', serializeProject(newProject(revenueSpec))],
    [
      // Import keeps fields it does not know, so this opens there as the project it is.
      'a Studio project that also has a drawing field',
      JSON.stringify({ ...JSON.parse(serializeProject(newProject(revenueSpec))), type: 'table' }),
    ],
    [
      'a chart result',
      JSON.stringify({ spec: { ...barChart, data: undefined }, data: rows, rowCount: 2 }),
    ],
    ['a chart result with its rows in the spec', JSON.stringify({ spec: barChart })],
  ])('sends %s to New chart', (_name, text) => {
    expect(kindOf(refusalOf(linkedChart, text))).toEqual(kindOf(WRAPPED));
  });

  const line = {
    mark: 'line',
    data: [
      { year: '2024-01-01', value: 3 },
      { year: '2025-01-01', value: 5 },
    ],
    encoding: {
      x: { field: 'year', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
  };
  it.each([
    ['layers', { layer: [line, { ...line, mark: 'point' }] }],
    [
      'a sankey',
      {
        type: 'sankey',
        data: [{ from: 'Coal', to: 'Power', amount: 5 }],
        encoding: {
          source: { field: 'from', type: 'nominal' },
          target: { field: 'to', type: 'nominal' },
          value: { field: 'amount', type: 'quantitative' },
        },
      },
    ],
    [
      'a graph',
      {
        type: 'graph',
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }],
      },
    ],
  ])('says Studio does not edit %s', (_name, spec) => {
    expect(kindOf(refusalOf(linkedChart, JSON.stringify(spec)))).toEqual(kindOf(OTHER_GRAPHIC));
  });

  it.each([
    [
      'an unknown field',
      { ...barChart, colour: 'red' },
      ProjectFormatError,
      'Unknown field "colour" at the top level',
    ],
    [
      'a drawing with a stray spec field, still read as a drawing',
      { ...barChart, spec: { title: 'Draft' } },
      ProjectFormatError,
      'Unknown field "spec" at the top level',
    ],
    [
      'a table with a stray spec field',
      { ...tableSpec(rows), spec: { title: 'Draft' } },
      ProjectFormatError,
      'Unknown field "spec" at the top level',
    ],
    [
      'layers with a stray spec field',
      { layer: [barChart], spec: { title: 'Draft' } },
      ProjectFormatError,
      'Unknown field "spec" at the top level',
    ],
    [
      'an unsafe source link',
      { ...barChart, chrome: { source: { text: 'WHO', href: 'javascript:alert(1)' } } },
      ProjectFormatError,
      'chrome.source.href must be an http, https or mailto link.',
    ],
    [
      '20,001 rows',
      {
        ...barChart,
        data: Array.from({ length: 20_001 }, (_, row) => ({ country: `C${row}`, value: row })),
      },
      ImportRefusedError,
      'Studio accepts up to 20,000 rows.',
    ],
  ])('refuses %s as import does', (_name, spec, type, message) => {
    const text = JSON.stringify(spec);

    const refusal = kindOf(refusalOf(linkedChart, text));

    expect(refusal).toEqual({ type, message, reason: undefined });
    expect(refusal).toEqual(kindOf(refusalOf(parseProject, text)));
  });
});
