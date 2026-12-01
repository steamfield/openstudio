/** Pins explicit destinations for all exposed assistant operation areas. */
import { assistantTools } from '@openstudio/core/assistant/tools';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { describe, expect, it } from 'vitest';
import { changeSection } from './change-section';

const ROUTES = {
  annotation: 'annotate',
  axis: 'refine',
  bars: 'refine',
  chartType: 'chart-type',
  colors: 'refine',
  columns: 'chart-type',
  data: 'data',
  document: null,
  labels: 'refine',
  layout: 'layout',
  legend: 'refine',
  lines: 'refine',
  map: 'refine',
  mark: 'refine',
  recipe: 'data',
  sorting: 'refine',
  table: 'refine',
  tableColumn: 'refine',
  text: 'annotate',
  theme: 'layout',
  tooltip: 'annotate',
};
describe('assistant operation destinations', () => {
  for (const tool of assistantTools())
    it(`${tool.operation} has an explicit place`, () => {
      const area = tool.operation.split('.')[0];
      const expected = Object.entries(ROUTES).find(([key]) => key === area);
      expect(expected).toBeDefined();
      const place = changeSection(tool.operation, revenueSpec);
      expect(place).toBeDefined();
      const tab =
        tool.operation === 'axis.setField' || tool.operation === 'mark.setSmallMultiples'
          ? 'chart-type'
          : expected?.[1];
      expect(place?.route).toEqual(
        tab === null ? null : tab === 'data' ? { name: 'data' } : { name: 'visualize', tab },
      );
    });
  it('unknown and inherited area names do not navigate', () => {
    expect(
      ['unknown.edit', 'constructor.edit', 'referenceLine.add', 'range.add', 'endLabel.set'].map(
        (name) => changeSection(`${name.split('.')[0]}.${name.split('.')[1]}`, revenueSpec),
      ),
    ).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
