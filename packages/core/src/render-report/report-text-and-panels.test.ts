/** Render report: text formatting, measured failures, facet panels and revenue data points. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { dataTable } from '../../test/generate/tables-custom';
import { newProject } from '../project';
import { formatReport } from './format';
import { type ReportSize, renderReport } from './report';
import { size } from './report.test-support';

it('formats a small chart as complete text in drawing order', () => {
  // Authored rendering settings/encodings pin the report input independently of gallery defaults.
  const spec: ChartSpec = {
    mark: 'bar',
    watermark: false,
    data: dataTable([{ region: 'North', value: 12 }]).rows,
    encoding: {
      x: { field: 'region', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
    },
    chrome: { title: 'One region', source: 'Test data' },
    annotations: [{ type: 'refline', y: 6, label: 'Target' }],
    theme: { colors: { categorical: ['#123456'], background: '#ffffff' } },
  };
  expect(
    formatReport(renderReport(newProject(spec), [size])),
  ).toBe(`Text widths are estimated. Sizes are check viewports only. File bounds are unavailable.
Bar chart showing One region across 1 category (1 data point)

chart (640 x 360 px)
title: "One region"; 1 line
source: "Test data"; 1 line
x axis: "North"
y axis: "0", "2", "4", "6", "8", "10", "12"
Series "Series" #123456: 1 marks; labels 1 drawn, 0 hidden
Legend: none
Annotation 0: "Target"; x 584, y 152, 35 x 16 px
Checks: none

Palette flags:
Color 0 has contrast 1.5:1 against the background (dark).`);
});

it('keeps range and reference labels attached to their source indexes after an unplaced note', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [
      { id: 'outside', type: 'text', x: 'not-a-date', y: 200, text: 'Outside' },
      { type: 'range', y1: 100, y2: 200, label: 'Band' },
      { type: 'refline', y: 300, label: 'Target' },
    ],
  };
  const layout = compileChart(structuredClone(spec), size);
  const band = layout.annotations.find(({ specIndex }) => specIndex === 1);
  const target = layout.annotations.find(({ specIndex }) => specIndex === 2);
  if (!band?.bounds || !target?.bounds)
    throw new Error('Expected both labeled annotations to draw');
  expect(renderReport(newProject(spec), [size]).sizes[0].annotations).toEqual([
    { index: 0, text: 'Outside', drawn: null, reason: 'Position is not on the chart axes.' },
    { index: 1, text: 'Band', drawn: band.bounds },
    { index: 2, text: 'Target', drawn: target.bounds },
  ]);
});

it('returns validation problems before a measurer that would fail compilation can run', () => {
  const project = newProject({ ...structuredClone(revenueSpec), data: [] });
  const problems = validateSpec(project.spec).errors.map(({ message }) => message);
  expect(
    renderReport(project, [size], () => {
      throw new Error('Compilation must not run for a refused spec');
    }),
  ).toEqual({
    kind: 'chart',
    estimated: false,
    fallbackFonts: [],
    sizes: [],
    paletteFlags: [],
    failure: { message: problems[0], problems },
  });
});

it('formats a measured failure with font substitutions and all distinct validation problems', () => {
  expect(
    formatReport({
      kind: 'map',
      estimated: false,
      sizes: [],
      paletteFlags: [],
      fallbackFonts: [{ wanted: 'Custom Font', drawn: 'Fallback' }],
      failure: {
        message: 'Cannot compile map',
        problems: ['Cannot compile map', 'Missing geometry'],
      },
    }),
  ).toBe(`Drawn with Fallback in place of Custom Font.
Could not draw this map: Cannot compile map
Missing geometry`);
});

it.each(['text', 'tick'] as const)(
  'recovers %s series from the color field when marks omit series keys',
  (mark) => {
    const base = {
      data: dataTable([
        { x: 1, y: 1, group: 'North', text: 'A' },
        { x: 2, y: 2, group: 'South', text: 'B' },
      ]).rows,
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
        text: { field: 'text', type: 'nominal' },
        color: {
          field: 'group',
          type: 'nominal',
          scale: { domain: ['North', 'South'], range: ['#123456', '#654321'] },
        },
      },
    } satisfies Pick<ChartSpec, 'data' | 'encoding'>;
    const spec: ChartSpec = mark === 'text' ? { ...base, mark: 'text' } : { ...base, mark: 'tick' };
    expect(renderReport(newProject(spec), [size]).sizes[0].series).toEqual([
      { name: 'North', color: '#123456', marks: 1, labelsDrawn: 0, labelsHidden: 0 },
      { name: 'South', color: '#654321', marks: 1, labelsDrawn: 0, labelsHidden: 0 },
    ]);
  },
);

it('reports each facet panel axis and annotation with its panel context', () => {
  // Authored rendering settings/encodings pin the report input independently of gallery defaults.
  const spec: ChartSpec = {
    mark: 'bar',
    data: dataTable([
      { group: 'North', category: 'A', value: 12 },
      { group: 'South', category: 'B', value: 10 },
    ]).rows,
    encoding: {
      x: { field: 'category', type: 'nominal', axis: { title: 'Category' } },
      y: { field: 'value', type: 'quantitative', axis: { title: 'Value' } },
      facet: { field: 'group', type: 'nominal' },
    },
    annotations: [{ type: 'refline', y: 5, label: 'Target', responsive: false }],
    responsive: { autoThin: false },
  };
  const layout = compileChart(structuredClone(spec), size);
  if (!layout.facet) throw new Error('Expected a faceted layout');
  const expectedAxes = layout.facet.panels.flatMap((panel) =>
    (['x', 'y'] as const).flatMap((axis) => {
      const item = panel.axes[axis];
      return item
        ? [
            {
              axis,
              title: `${panel.header.text}: ${item.label ?? axis}`,
              tickLabels: item.ticks.map(({ label }) => label),
              ...(item.tickAngle === undefined ? {} : { angle: item.tickAngle }),
            },
          ]
        : [];
    }),
  );
  const expectedAnnotations = layout.facet.panels.map((panel) => {
    const annotation = panel.annotations[0];
    if (!annotation?.bounds) throw new Error('Expected a drawn panel annotation');
    return {
      index: 0,
      text: 'Target',
      drawn: annotation.bounds,
      reason: `Panel ${JSON.stringify(panel.header.text)}.`,
    };
  });
  const report = renderReport(newProject(spec), [size]);
  expect({ axes: report.sizes[0].axes, annotations: report.sizes[0].annotations }).toEqual({
    axes: expectedAxes,
    annotations: expectedAnnotations,
  });
  expect(
    formatReport(report)
      .split('\n')
      .filter((line) => line.startsWith('Annotation ')),
  ).toEqual(
    expectedAnnotations.map(
      ({ index, text, drawn, reason }) =>
        `Annotation ${index}: ${JSON.stringify(text)}; x ${Math.round(drawn.x)}, y ${Math.round(drawn.y)}, ${Math.round(drawn.width)} x ${Math.round(drawn.height)} px; ${reason}`,
    ),
  );
});

it('reports phone notes demoted to footnotes without their stale callout boxes', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    responsive: { compactAnnotationLimit: 0 },
    annotations: [
      { type: 'text', x: '2020-01-01', y: 200, text: 'First' },
      { type: 'text', x: '2020-01-01', y: 200, text: 'Second' },
    ],
  };
  const phone: ReportSize = { id: 'phone', width: 320, height: 400 };
  const report = renderReport(newProject(spec), [phone]);
  expect(report.sizes[0].annotations).toEqual([
    { index: 0, text: 'First', drawn: null, reason: 'Shown as footnote 1.' },
    { index: 1, text: 'Second', drawn: null, reason: 'Shown as footnote 2.' },
  ]);
  expect(
    formatReport(report)
      .split('\n')
      .filter((line) => line.startsWith('Annotation ')),
  ).toEqual([
    'Annotation 0: "First"; Shown as footnote 1.',
    'Annotation 1: "Second"; Shown as footnote 2.',
  ]);
});

it.each(['line', 'area', 'line with points', 'area with points'] as const)(
  'counts revenue %s data points and drawn endpoint labels without counting area outlines twice',
  (mark) => {
    const spec = structuredClone(revenueSpec);
    const type = mark.startsWith('line') ? 'line' : 'area';
    spec.mark = mark.endsWith('points') ? { type, point: true } : type;
    const chartSize: ReportSize = { id: 'chart', width: 768, height: 480 };
    const report = renderReport(newProject(spec), [chartSize]);
    const series = [
      {
        name: 'Amazon',
        color: type === 'line' ? '#1f6afc' : '#005f9a',
        marks: 6,
        labelsDrawn: 1,
        labelsHidden: 0,
      },
      {
        name: 'Apple',
        color: type === 'line' ? '#960000' : '#be0600',
        marks: 6,
        labelsDrawn: 1,
        labelsHidden: 0,
      },
      {
        name: 'Alphabet',
        color: type === 'line' ? '#00754d' : '#00a282',
        marks: 6,
        labelsDrawn: 1,
        labelsHidden: 0,
      },
      {
        name: 'Microsoft',
        color: type === 'line' ? '#a00eb2' : '#d447d2',
        marks: 6,
        labelsDrawn: 1,
        labelsHidden: 0,
      },
      {
        name: 'Meta',
        color: type === 'line' ? '#966e00' : '#c08400',
        marks: 6,
        labelsDrawn: 1,
        labelsHidden: 0,
      },
    ];
    expect({ series: report.sizes[0].series, legend: report.sizes[0].legend }).toEqual({
      series,
      legend: { entries: [], directLabels: true },
    });
    expect(
      formatReport(report)
        .split('\n')
        .filter((line) => /^(Series |Legend:)/.test(line)),
    ).toEqual([
      ...series.map(
        (item) => `Series "${item.name}" ${item.color}: 6 marks; labels 1 drawn, 0 hidden`,
      ),
      'Legend: none (series labelled at line ends)',
    ]);
  },
);

it.each(['legend', 'both', 'facet'] as const)(
  'reports the actual revenue identification surfaces with %s',
  (variant) => {
    const spec: ChartSpec = { ...structuredClone(revenueSpec) };
    if (variant === 'legend') spec.endpointLabels = false;
    if (variant === 'both') spec.legend = { show: true };
    if (variant === 'facet') spec.encoding.facet = { field: 'company', type: 'nominal' };
    const report = renderReport(newProject(spec), [size]);
    const names = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'];
    const colors = ['#1f6afc', '#960000', '#00754d', '#a00eb2', '#966e00'];
    expect({ series: report.sizes[0].series, legend: report.sizes[0].legend }).toEqual({
      series: (variant === 'facet' ? [...names].sort() : names).map((name) => ({
        name,
        color: colors[names.indexOf(name)],
        marks: 6,
        labelsDrawn: variant === 'both' ? 1 : 0,
        labelsHidden: 0,
      })),
      legend: { entries: names },
    });
    expect(
      formatReport(report)
        .split('\n')
        .filter((line) => line.startsWith('Legend:')),
    ).toEqual(['Legend: "Amazon", "Apple", "Alphabet", "Microsoft", "Meta"']);
  },
);

it('reports only the notes drawn from the compact list', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [{ type: 'refline', y: 200, label: 'Full label' }],
    overrides: { compact: { annotations: [{ type: 'refline', y: 300, label: 'Short' }] } },
  };
  const phone = { ...size, width: 330 };
  const layout = compileChart(structuredClone(spec), phone);
  expect(renderReport(newProject(spec), [phone]).sizes[0].annotations).toEqual([
    { index: 0, text: 'Short', drawn: layout.annotations[0].bounds },
  ]);
});
