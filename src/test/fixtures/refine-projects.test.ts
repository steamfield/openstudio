/** The no-series fixture matches an authored chart-type choice. */
import { expect, test } from 'vitest';
import { deriveChartType } from '../../core/chart-type';
import { newChartFromText } from '../../core/new-chart';
import { chartOf } from '../../core/spec-kind';
import { run } from './operation-assertions';
import { singleLineProject } from './refine-projects';

test('singleLineProject keeps the ungrouped line choice and authored extras', () => {
  const chosen = run(newChartFromText('year,company,revenue,region\n2023-01-01,Acme,20,North\n2024-01-01,Acme,25,North'), 'chartType.choose', {
    type: 'line', assignment: { labels: ['year'], values: ['revenue'] },
  });
  if (!chosen.ok) throw new Error(chosen.message);
  const expected = chartOf(chosen.project.spec);
  if (!expected?.encoding.y) throw new Error('Expected a value axis.');
  expected.labels = { color: '#333333' };
  expected.legend = { columns: 2 };
  expected.seriesStyles = { Other: { opacity: 0.5 } };
  expected.encoding.y.axis = { labelAngle: -45 };
  const chart = singleLineProject().spec;
  expect(chart).toEqual({ ...expected, data: chart.data });
  expect(chart.data.map(({ _rowId, ...row }) => row)).toEqual(expected.data.map(({ _rowId, ...row }) => row));
  expect(new Set(chart.data.map(({ _rowId }) => _rowId)).size).toBe(2);
  expect(deriveChartType(chart)).toBe('line');
  expect(chartOf(chart)?.encoding.color).toBeUndefined();
});
