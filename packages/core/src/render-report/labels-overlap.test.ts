/** Category spacing in the compiled chart, including panel axes and thinned labels. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { chartReport } from './chart';

const size = { id: 'chart', width: 766, height: 500 } as const;

function ranking(count: number) {
  return {
    mark: 'bar',
    watermark: false,
    labels: false,
    theme: { colors: { background: '#ffffff' } },
    data: dataTable(
      Array.from({ length: count }, (_, i) => ({
        state: `State ${i}`,
        value: i + 1,
        region: i < 20 ? 'North' : 'South',
      })),
    ).rows,
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'state', type: 'nominal' },
    },
  } satisfies ChartSpec;
}

function overlap(message: string) {
  return { code: 'labels.overlap', severity: 'warning', path: '/encoding/y', message };
}

it('fits 51 state labels at the suggested height rounded up to ten pixels', () => {
  const spec = ranking(51);
  expect(chartReport(spec, size).report.checks).toEqual([
    overlap(
      '51 category labels overlap at 500 px high. Use layout.setHeight with 880 px or keep fewer rows with recipe.setFilter.',
    ),
  ]);
  expect(chartReport(spec, { ...size, height: 880 }).report.checks).toEqual([]);
});

it('suggests filtering when the state labels need more than the maximum height', () => {
  expect(chartReport(ranking(200), size).report.checks).toEqual([
    overlap(
      '200 category labels overlap at 500 px high. Even 2400 px with layout.setHeight is too short. Keep fewer rows with recipe.setFilter.',
    ),
  ]);
});

it('checks each panel separately and allows height for every row of panels', () => {
  const spec: ChartSpec = ranking(30);
  spec.encoding.row = { field: 'region', type: 'nominal' };
  expect(chartReport(spec, size).report.checks).toEqual([
    overlap(
      'Panel "North" has 20 category labels that overlap at 500 px high. Use layout.setHeight with 760 px or keep fewer rows with recipe.setFilter.',
    ),
  ]);
  expect(chartReport(spec, { ...size, height: 760 }).report.checks).toEqual([]);
});

it('warns once for several crowded panels, with a height that clears the most crowded', () => {
  const spec: ChartSpec = ranking(45);
  spec.encoding.row = { field: 'region', type: 'nominal' };
  const [warning, ...rest] = chartReport(spec, size).report.checks;
  expect(rest).toEqual([]);
  expect(warning.message).toMatch(
    /^2 panels, starting with "North", have category labels that overlap at 500 px high\. Use layout\.setHeight with \d+ px /,
  );
  const height = Number(warning.message.match(/with (\d+) px/)?.[1]);
  expect(chartReport(spec, { ...size, height }).report.checks).toEqual([]);
  expect(chartReport(spec, { ...size, height: height - 10 }).report.checks).toHaveLength(1);
});

it.each([1, 15])('leaves a ranking with %i categories alone', (count) => {
  expect(chartReport(ranking(count), size).report.checks).toEqual([]);
});

it('ignores a horizontal band axis', () => {
  const spec = ranking(51);
  const { x, y } = spec.encoding;
  expect(chartReport({ ...spec, encoding: { x: y, y: x } }, size).report.checks).toEqual([]);
});

it.each(['quantitative', 'temporal'] as const)(
  'ignores closely spaced explicit %s ticks',
  (type) => {
    const spec = ranking(51);
    const values = spec.data.map((_, i) => (type === 'quantitative' ? i : `${1980 + i}-01-01`));
    const { report } = chartReport(
      {
        ...spec,
        mark: 'point',
        data: spec.data.map((row, i) => ({ ...row, state: values[i] })),
        encoding: { x: spec.encoding.x, y: { field: 'state', type, axis: { values } } },
      },
      size,
    );
    expect(report.axes.find(({ axis }) => axis === 'y')?.tickLabels).toHaveLength(51);
    expect(report.checks).toEqual([]);
  },
);

it('leaves the category ticks OpenChart already thinned alone', () => {
  const { report } = chartReport({ ...ranking(51), mark: 'point' }, size);
  expect(report.axes.find(({ axis }) => axis === 'y')?.tickLabels).toHaveLength(26);
  expect(report.checks).toEqual([]);
});

it('accepts exactly one line of space between labels without rounding up again', () => {
  const spec: ChartSpec = ranking(35);
  spec.encoding.y = { field: 'state', type: 'nominal', scale: { padding: 0 } };
  // 546 plot pixels at 620 px high give each label exactly 13 × 1.2 px.
  expect(chartReport(spec, { ...size, height: 620 }).report.checks).toEqual([]);
  expect(chartReport(spec, size).report.checks).toEqual([
    overlap(
      '35 category labels overlap at 500 px high. Use layout.setHeight with 620 px or keep fewer rows with recipe.setFilter.',
    ),
  ]);
});
