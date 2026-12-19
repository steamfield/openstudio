import { expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { newProject } from '../project';
import { formatReport } from './format';
import { type RenderReport, renderReport } from './report';
import { reportSizes } from './sizes';

const base: RenderReport = {
  kind: 'chart',
  estimated: true,
  fallbackFonts: [],
  altText: 'A simple chart',
  paletteFlags: [],
  sizes: [
    {
      size: { id: 'chart', width: 768, height: 480 },
      chrome: [],
      axes: [],
      series: [],
      legend: null,
      annotations: [],
      checks: [],
    },
  ],
};

it('starts with the estimate and includes the chart description and size', () => {
  const text = formatReport(base);
  expect(text.startsWith('Text widths are estimated.')).toBe(true);
  expect(text).toContain('A simple chart');
  expect(text).toContain('768');
  expect(text).toContain('480');
});

it('omits the estimate line when text was measured', () => {
  const text = formatReport({ ...base, estimated: false });
  expect(text).not.toContain('Text widths are estimated.');
  expect(text).toContain('A simple chart');
});

it('limits a 30-item series list to twelve and states the remainder', () => {
  const series = Array.from({ length: 30 }, (_, i) => ({
    name: `series-${String(i + 1).padStart(2, '0')}`,
    color: '#123456',
    marks: 1,
    labelsDrawn: 1,
    labelsHidden: 0,
  }));
  const text = formatReport({ ...base, sizes: [{ ...base.sizes[0], series }] });
  for (const item of series.slice(0, 12)) expect(text).toContain(item.name);
  for (const item of series.slice(12)) expect(text).not.toContain(item.name);
  expect(text).toContain('and 18 more');
});

it('includes the report sections in order and rounds annotation pixels', () => {
  const report: RenderReport = {
    ...base,
    paletteFlags: [{ kind: 'similar', index: 0, partner: 1 }],
    sizes: [
      {
        ...base.sizes[0],
        chrome: [{ part: 'title', text: 'Headline', lines: 2, truncated: true }],
        axes: [{ axis: 'x', title: 'Year', tickLabels: ['2020', '2021'] }],
        series: [{ name: 'Revenue', color: '#123456', marks: 2, labelsDrawn: 1, labelsHidden: 1 }],
        legend: { entries: ['First', 'Second'] },
        annotations: [
          { index: 0, text: 'Note', drawn: { x: 12.4, y: 20.7, width: 40.2, height: 15.9 } },
        ],
        checks: [
          {
            code: 'test.check',
            severity: 'warning',
            message: 'Check this',
            path: '/theme',
            fix: { label: 'Fix it', changes: ['/theme = 12'] },
          },
        ],
      },
    ],
  };
  const text = formatReport(report);
  const ordered = [
    'A simple chart',
    'Headline',
    'Year',
    'Revenue',
    'First',
    'Note',
    'Check this',
    'Fix it',
    '/theme',
  ];
  const positions = ordered.map((part) => text.indexOf(part));
  expect(positions.every((position) => position >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  for (const value of ['#123456', '2020', '2021', 'Second', '12', '21', '40', '16'])
    expect(text).toContain(value);
  expect(text).not.toContain('12.4');
  expect(text).not.toContain('20.7');
});

it.each(['ticks', 'legend', 'annotations', 'checks'] as const)(
  'limits the %s list and preserves the first twelve entries',
  (kind) => {
    const names = Array.from({ length: 13 }, (_, i) => `item-${String(i + 1).padStart(2, '0')}`);
    const size = { ...base.sizes[0] };
    if (kind === 'ticks') size.axes = [{ axis: 'x', tickLabels: names }];
    if (kind === 'legend') size.legend = { entries: names };
    if (kind === 'annotations')
      size.annotations = names.map((text, index) => ({ index, text, drawn: null }));
    if (kind === 'checks')
      size.checks = names.map((message) => ({
        code: 'test',
        severity: 'warning',
        path: '/',
        message,
      }));
    const text = formatReport({ ...base, sizes: [size] });
    for (const name of names.slice(0, 12)) expect(text).toContain(name);
    expect(text).not.toContain(names[12]);
    expect(text).toContain('and 1 more');
    if (kind === 'ticks') size.axes = [{ axis: 'x', tickLabels: names.slice(0, 12) }];
    if (kind === 'legend') size.legend = { entries: names.slice(0, 12) };
    if (kind === 'annotations') size.annotations = size.annotations.slice(0, 12);
    if (kind === 'checks') size.checks = size.checks.slice(0, 12);
    const atLimit = formatReport({ ...base, sizes: [size] });
    for (const name of names.slice(0, 12)) expect(atLimit).toContain(name);
    expect(atLimit).not.toContain('more');
  },
);

it.each(['chart', 'table', 'map'] as const)(
  'formats a %s report with its size and details',
  (kind) => {
    const size = {
      ...base.sizes[0],
      ...(kind === 'table'
        ? { table: { columns: [{ name: 'Region' }], rowsShown: 1, rows: 3, overflowsPhone: true } }
        : {}),
      ...(kind === 'map' ? { map: { regions: 7, warnings: ['Unmatched keys'] } } : {}),
    };
    const text = formatReport({ ...base, kind, sizes: [size] });
    expect(text).toContain('768');
    expect(text).toContain('480');
    if (kind === 'table') {
      expect(text).toContain('Region');
      expect(text).toContain('3');
    }
    if (kind === 'map') {
      expect(text).toContain('7');
      expect(text).toContain('Unmatched keys');
    }
  },
);

it.each(referencePatterns)('formats the $id sample within the output budget', ({ spec }) => {
  const project = newProject(structuredClone(spec));
  const report = renderReport(project, reportSizes(project));
  const text = formatReport(report);
  expect(report.sizes.map(({ size }) => size)).toEqual(reportSizes(project));
  expect(text.length).toBeLessThan(6000);
});

it('caps every quoted report string at 120 characters plus an ellipsis', () => {
  const long = 'x'.repeat(121);
  const quoted = `"${'x'.repeat(120)}…"`;
  const size: RenderReport['sizes'][number] = {
    ...base.sizes[0],
    chrome: [{ part: 'title', text: long, lines: 1, truncated: false }],
    axes: [{ axis: 'x', title: long, tickLabels: [long] }],
    series: [{ name: long, color: '#123456', marks: 1, labelsDrawn: 1, labelsHidden: 0 }],
    legend: { entries: [long] },
    annotations: [{ index: 0, text: long, drawn: null }],
    table: { columns: [{ name: long }], rowsShown: 1, rows: 1, overflowsPhone: false },
  };
  expect(formatReport({ ...base, sizes: [size] })).toBe(
    [
      'Text widths are estimated. Sizes are check viewports only. File bounds are unavailable.',
      'A simple chart',
      '',
      'chart (768 x 480 px)',
      `title: ${quoted}; 1 line`,
      `x axis ${quoted}: ${quoted}`,
      `Series ${quoted} #123456: 1 marks; labels 1 drawn, 0 hidden`,
      `Legend: ${quoted}`,
      `Annotation 0: ${quoted}; not drawn`,
      `Table: 1 of 1 rows; columns ${quoted}; phone overflow: no`,
      'Checks: none',
    ].join('\n'),
  );
});
