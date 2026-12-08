import { type ChartSpec, type TableSpec, wrapText } from '@opendata-ai/openchart-core';
import {
  compileChart,
  compileGeoMap,
  compileTable,
  diagnoseChart,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { referencePatterns, revenueSpec } from '../../samples/patterns';
import { newProject } from '../project';
import { overflowsPhone } from '../table/phone-fit';
import { paletteFlags } from '../theme/checks';
import { type MeasureText, type ReportSize, renderReport } from './report';
import { reportSizes } from './sizes';

const sample = (id: string) => {
  const found = referencePatterns.find((pattern) => pattern.id === id);
  if (!found) throw new Error(`Missing sample ${id}`);
  return structuredClone(found.spec);
};
const sizes: ReportSize[] = [
  { id: 'chart', width: 768, height: 480 },
  { id: 'phone', width: 320, height: 400 },
];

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
    { name: 'Amazon', color: '#0f766e' },
    { name: 'Apple', color: '#52525b' },
    { name: 'Alphabet', color: '#78716c' },
    { name: 'Microsoft', color: '#64748b' },
    { name: 'Meta', color: '#71717a' },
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
    if (!legend || legend.type !== 'categorical') throw new Error('Expected a categorical legend');
    expect(legend.entries.map(({ label }) => label)).toEqual(entries);
  }
  expect(renderReport(newProject(spec), sizes).sizes.map(({ legend }) => legend)).toEqual([
    { entries },
    { entries },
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
  expect([visible, hidden]).toEqual([5, 5]);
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
  const report = renderReport(newProject(spec), sizes);
  // The spec's own color range replaces the palette, so palette flags cannot apply.
  expect(report.paletteFlags).toEqual([]);
  const paletteSpec: ChartSpec = structuredClone(spec);
  if (paletteSpec.encoding.color && 'scale' in paletteSpec.encoding.color)
    delete paletteSpec.encoding.color.scale;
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
  const spec: TableSpec = {
    type: 'table',
    watermark: false,
    data: [{ region: 'North', value: 12 }],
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
      checks: [],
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

it('returns validation problems for an invalid chart rather than throwing', () => {
  const spec = {
    ...structuredClone(revenueSpec),
    encoding: { ...revenueSpec.encoding, x: { field: 'missing', type: 'quantitative' } },
  } as ChartSpec;
  const problems = validateSpec(spec).errors.map(({ message }) => message);
  expect(problems).toHaveLength(2);
  const report = renderReport(newProject(spec), sizes);
  expect(report.failure?.message).toBeTruthy();
  expect(report.failure?.problems).toEqual(problems);
  expect(report.sizes).toEqual([]);
});

it('reports a compile error even when validation accepts the map', () => {
  const spec = sample('map');
  if (!('type' in spec) || spec.type !== 'map') throw new Error('Map sample missing');
  spec.geo.features = {
    type: 'Topology',
    objects: {
      countries: {
        type: 'GeometryCollection',
        geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
      },
    },
    arcs: [
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ],
    ],
  };
  spec.geo.objectKey = 'missing';
  expect(validateSpec(spec).errors).toEqual([]);
  const report = renderReport(newProject(spec), sizes);
  expect(report.failure).toEqual({
    message: 'Geographic object "missing" is missing from the topology.',
    problems: [],
  });
  expect(report.sizes).toEqual([]);
});

it('diagnoses each layout separately when a note is hidden on the phone', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [{ type: 'text', x: 'not-a-date', y: 200, text: 'Outside', responsive: 'hide' }],
  };
  const layouts = sizes.map((size) => compileChart(structuredClone(spec), size));
  const expected = layouts.map((layout) =>
    diagnoseChart(spec, layout).map(({ code, severity, message, path }) => ({
      code,
      severity,
      message,
      path,
    })),
  );
  expect(expected.map((checks) => checks.map(({ code }) => code))).toEqual([
    ['annotations.unplaced'],
    [],
  ]);
  const report = renderReport(newProject(spec), sizes);
  expect(
    report.sizes.map(({ checks }) =>
      checks.map(({ code, severity, message, path }) => ({ code, severity, message, path })),
    ),
  ).toEqual(expected);
});

it('uses the requested phone dimensions even when the spec has authored dimensions', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    width: 768,
    height: 480,
    chrome: { title: 'A title that wraps on a narrow phone screen' },
  };
  const phone = sizes[1];
  const title = compileChart(
    { ...structuredClone(spec), width: phone.width, height: phone.height },
    phone,
  ).chrome.title;
  if (!title) throw new Error('Title missing from phone layout');
  const lines = wrapText(
    title.text,
    title.style.fontSize,
    title.style.fontWeight,
    title.maxWidth,
    undefined,
    title.style.fontFamily,
  ).length;
  expect(lines).toBe(2);
  const report = renderReport(newProject(spec), sizes);
  expect(report.sizes[1]?.chrome.find((item) => item.part === 'title')?.lines).toBe(lines);
});

it('reports validation failure for a chart with no rows', () => {
  const project = newProject({ ...structuredClone(revenueSpec), data: [] });
  const problems = validateSpec(project.spec).errors.map(({ message }) => message);
  expect(problems).toEqual(['Spec error: "data" must be a non-empty array']);
  const report = renderReport(project, sizes);
  expect(report.failure).toEqual({ message: problems[0], problems });
  expect(report.sizes).toEqual([]);
});

it('identifies an annotation without text by index', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [{ type: 'refline', y: 300 }],
  };
  const report = renderReport(newProject(spec), sizes);
  expect(
    report.sizes.map(({ annotations }) => annotations.map(({ index, text }) => ({ index, text }))),
  ).toEqual([[{ index: 0, text: 'refline' }], [{ index: 0, text: 'refline' }]]);
});

it('reports placed annotation boxes and unplaced notes in spec order', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [
      { type: 'text', x: '2020-01-01', y: 200, text: 'Placed' },
      { type: 'text', x: 'not-a-date', y: 200, text: 'Outside' },
    ],
  };
  const layouts = sizes.map((size) => compileChart(structuredClone(spec), size));
  expect(layouts.map((layout) => layout.unplacedAnnotations)).toEqual([[1], [1]]);
  const report = renderReport(newProject(spec), sizes);
  expect(
    report.sizes.map(({ annotations }) =>
      annotations.map(({ index, text, drawn }) => ({ index, text, drawn })),
    ),
  ).toEqual(
    layouts.map((layout) => [
      { index: 0, text: 'Placed', drawn: layout.annotations[0].bounds },
      { index: 1, text: 'Outside', drawn: null },
    ]),
  );
  for (const size of report.sizes) expect(size.annotations[1].reason).toBeTruthy();
});

it('does not mutate the input project while compiling', () => {
  const project = newProject(structuredClone(revenueSpec));
  const before = structuredClone(project);
  const report = renderReport(project, reportSizes(project));
  expect(report.sizes.map(({ size }) => size)).toEqual(sizes);
  expect(project).toEqual(before);
});

it('marks missing theme fonts as estimated when no measurer is available', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    theme: { fonts: { family: 'Unavailable Test Font' } },
  };
  const report = renderReport(newProject(spec), sizes);
  expect(report.estimated).toBe(true);
  expect(Array.isArray(report.fallbackFonts)).toBe(true);
  expect(report.sizes.map(({ size }) => size)).toEqual(sizes);
});
