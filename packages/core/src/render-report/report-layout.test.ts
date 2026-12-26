/** Render report: layout summaries for charts, tables and maps at each size. */
import { type ChartSpec, type TableSpec, wrapText } from '@opendata-ai/openchart-core';
import {
  compileChart,
  compileGeoMap,
  compileTable,
  diagnoseChart,
} from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { dataTable } from '../../test/generate/tables-custom';
import { newProject } from '../project';
import { overflowsPhone } from '../table/phone-fit';
import { paletteFlags } from '../theme/checks';
import { type MeasureText, type ReportSize, renderReport } from './report';
import { sample, sizes } from './report.test-support';

it('reports chart axes and alt text from the layout at each requested size', () => {
  const project = newProject(structuredClone(revenueSpec));
  const report = renderReport(project, sizes);
  const layouts = sizes.map((size) => compileChart(structuredClone(revenueSpec), size));
  expect(report.kind).toBe('chart');
  expect(report.altText).toBe(layouts[0].a11y.altText);
  expect(report.sizes.map(({ size, axes }) => ({ size, axes }))).toEqual(
    layouts.map((layout, i) => ({
      size: sizes[i],
      axes: (['x', 'y', 'y2'] as const).flatMap((axis) => {
        const item = layout.axes[axis];
        return item
          ? [
              {
                axis,
                ...(item.label === undefined ? {} : { title: item.label }),
                tickLabels: item.ticks.map(({ label }) => label),
                ...(item.tickAngle === undefined ? {} : { angle: item.tickAngle }),
              },
            ]
          : [];
      }),
    })),
  );
});

it('reports the named series and their resolved colors', () => {
  const report = renderReport(newProject(structuredClone(revenueSpec)), sizes);
  const expected = [
    { name: 'Amazon', color: '#1f6afc' },
    { name: 'Apple', color: '#960000' },
    { name: 'Alphabet', color: '#00754d' },
    { name: 'Microsoft', color: '#a00eb2' },
    { name: 'Meta', color: '#966e00' },
  ];
  expect(
    report.sizes.map(({ series }) => series.map(({ name, color }) => ({ name, color }))),
  ).toEqual([expected, expected]);
});

it('reports every drawn legend entry at chart and phone sizes', () => {
  const spec: ChartSpec = { ...structuredClone(revenueSpec), endpointLabels: false };
  const entries = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'];
  for (const size of sizes) {
    const legend = compileChart(structuredClone(spec), size).legend;
    if (legend?.type !== 'categorical') throw new Error('Expected a categorical legend');
    expect(legend.entries.map(({ label }) => label)).toEqual(entries);
  }
  expect(renderReport(newProject(spec), sizes).sizes.map(({ legend }) => legend)).toEqual([
    { entries },
    { entries },
  ]);
});

it('measures an uppercase eyebrow with its prefix but reports the authored words', () => {
  const eyebrow = 'How incomes changed';
  const project = newProject({
    ...structuredClone(revenueSpec),
    chrome: { eyebrow },
    theme: { chrome: { eyebrow: { prefix: 'Report: ' } } },
  });
  const measure: MeasureText = (text, height) => ({
    height,
    width: [...text].reduce((width, c) => width + (/[A-Z]/.test(c) ? 13 : 7), 0),
  });
  expect(renderReport(project, sizes, measure).sizes.map(({ chrome }) => chrome)).toEqual([
    [{ part: 'eyebrow', text: eyebrow, lines: 1, truncated: false }],
    [{ part: 'eyebrow', text: eyebrow, lines: 2, truncated: false }],
  ]);
});

it('counts the displayed prefix and authored letter spacing when a phone headline wraps', () => {
  const title = 'Sales across 2025';
  const project = newProject({
    ...structuredClone(revenueSpec),
    chrome: { title },
    theme: { chrome: { title: { prefix: 'Report: ', letterSpacing: 4 } } },
  });
  // The 25 characters fit in one line at 10 px each. Only the prefixed and
  // tracked headline needs a second line in the phone layout.
  const measure: MeasureText = (text, height, ...options) => ({
    height,
    width: text.length * (10 + (options[3] ?? 0)),
  });
  const report = renderReport(project, sizes, measure);
  expect(report.sizes.map(({ chrome }) => chrome)).toEqual([
    [{ part: 'title', text: title, lines: 1, truncated: false }],
    [{ part: 'title', text: title, lines: 2, truncated: false }],
  ]);
});

it('wraps title text at each size and uses a supplied measurer', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    chrome: { title: 'A title that wraps on a narrow phone screen' },
  };
  const project = newProject(spec);
  const measure: MeasureText = (text, fontSize) => ({ width: text.length * 20, height: fontSize });
  for (const measurer of [undefined, measure]) {
    const report = renderReport(project, sizes, measurer);
    const expected = sizes.map((size) => {
      const title = compileChart(structuredClone(spec), {
        ...size,
        ...(measurer ? { measureText: measurer } : {}),
      }).chrome.title;
      if (!title) throw new Error('Title missing from compiled layout');
      const lines = wrapText(
        title.text,
        title.style.fontSize,
        title.style.fontWeight,
        title.maxWidth,
        measurer,
        title.style.fontFamily,
      ).length;
      return {
        part: 'title',
        text: title.text,
        lines,
        truncated: title.maxLines !== undefined && lines > title.maxLines,
      };
    });
    expect(report.estimated).toBe(measurer === undefined);
    expect(report.sizes.map((size) => size.chrome.find(({ part }) => part === 'title'))).toEqual(
      expected,
    );
  }
  const heuristic = renderReport(project, sizes);
  const measured = renderReport(project, sizes, measure);
  expect(heuristic.sizes.map((s) => s.chrome.find((c) => c.part === 'title')?.lines)).not.toEqual(
    measured.sizes.map((s) => s.chrome.find((c) => c.part === 'title')?.lines),
  );
});

it('counts labels hidden by collision separately from labels drawn', () => {
  const spec = sample('ranking') as ChartSpec;
  const size: ReportSize = { id: 'phone', width: 320, height: 100 };
  const layout = compileChart(structuredClone(spec), size);
  const visible = layout.marks.filter((mark) => 'label' in mark && mark.label?.visible).length;
  const hidden = layout.marks.filter(
    (mark) => 'label' in mark && mark.label && !mark.label.visible,
  ).length;
  expect([visible, hidden]).toEqual([3, 7]);
  const series = renderReport(newProject(spec), [size]).sizes[0]?.series ?? [];
  expect(
    series.map(({ marks, labelsDrawn, labelsHidden }) => ({ marks, labelsDrawn, labelsHidden })),
  ).toEqual([{ marks: 10, labelsDrawn: visible, labelsHidden: hidden }]);
});

it('reports diagnostics and fix advice for both layouts and the theme palette', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    theme: {
      fonts: { sizes: { axisTick: 8 } },
      colors: { categorical: ['#777777', '#777777'], background: '#ffffff' },
    },
  };
  const color = spec.encoding.color;
  if (!color || !('field' in color) || !color.scale) throw new Error('Missing sample colors');
  color.scale.range = ['#008800', '#4444bb', '#773311', '#782097', '#003366'];
  const report = renderReport(newProject(spec), sizes);
  // The spec's own color range replaces the palette, so palette flags cannot apply.
  expect(report.paletteFlags).toEqual([]);
  const paletteSpec: ChartSpec = structuredClone(spec);
  if (paletteSpec.encoding.color && 'scale' in paletteSpec.encoding.color)
    delete paletteSpec.encoding.color.scale?.range;
  expect(renderReport(newProject(paletteSpec), sizes).paletteFlags).toEqual(
    paletteFlags(spec.theme?.colors),
  );
  for (const [index, size] of sizes.entries()) {
    const diagnostics = diagnoseChart(spec, compileChart(structuredClone(spec), size));
    const checks = report.sizes[index]?.checks ?? [];
    expect(
      checks.map(({ code, severity, message, path }) => ({ code, severity, message, path })),
    ).toEqual(
      diagnostics.map(({ code, severity, message, path }) => ({ code, severity, message, path })),
    );
    const fix = checks.find(({ code }) => code === 'type.small-axis')?.fix;
    expect(fix).toEqual({
      label: 'Use 12px axis labels',
      changes: ['/theme/fonts/sizes/axisTick = 12'],
    });
  }
});

it('reports table columns, displayed rows and phone overflow at both sizes', () => {
  const spec = sample('table') as TableSpec;
  spec.mobileLayout = 'scroll';
  const report = renderReport(newProject(spec), sizes);
  expect(report.kind).toBe('table');
  expect(report.sizes.map(({ size, table }) => ({ size, table }))).toEqual(
    sizes.map((size) => {
      const layout = compileTable(structuredClone(spec), size);
      return {
        size,
        table: {
          columns: layout.columns.map((column) => ({
            name: column.label,
            ...(spec.columns.find((item) => item.key === column.key)?.format === undefined
              ? {}
              : { format: spec.columns.find((item) => item.key === column.key)?.format }),
          })),
          rowsShown: layout.rows.length,
          rows: spec.data.length,
          overflowsPhone: overflowsPhone(spec),
        },
      };
    }),
  );
});

it('reports the complete layout summary for a small table', () => {
  // Keep these authored columns and their settings when reading the table.
  const spec: TableSpec = {
    type: 'table',
    mobileLayout: 'priority',
    watermark: false,
    data: dataTable([{ region: 'North', value: 12 }]).rows,
    columns: [
      { key: 'region', label: 'Region' },
      { key: 'value', label: 'Value' },
    ],
  };
  expect(overflowsPhone(spec)).toBe(false);
  const report = renderReport(newProject(spec), sizes);
  expect(report.sizes).toEqual(
    sizes.map((size) => ({
      size,
      chrome: [],
      axes: [],
      series: [],
      legend: null,
      annotations: [],
      checks:
        size.id === 'phone'
          ? [
              {
                code: 'table.hidden-columns',
                severity: 'warning',
                path: '/mobileLayout',
                message:
                  'At 320 px wide, readers must open row details to see "Value". Use table.setPhoneLayout with scroll or tableColumn.setPriority with priority 1.',
              },
            ]
          : [],
      table: {
        columns: [{ name: 'Region' }, { name: 'Value' }],
        rowsShown: 1,
        rows: 1,
        overflowsPhone: false,
      },
    })),
  );
});

it('reports map feature counts and engine warnings at both sizes', () => {
  const spec = sample('map');
  const report = renderReport(newProject(spec), sizes);
  expect(report.kind).toBe('map');
  expect(report.sizes.map(({ size, map }) => ({ size, map }))).toEqual(
    sizes.map((size) => {
      const layout = compileGeoMap(structuredClone(spec), size);
      return {
        size,
        map: {
          regions: layout.features.length,
          warnings: layout.warnings.map(({ message }) => message),
        },
      };
    }),
  );
});
