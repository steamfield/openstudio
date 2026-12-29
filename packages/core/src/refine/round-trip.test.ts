/** Every gallery declaration must have a bounded, readable operation. */
import { expect, test } from 'vitest';
import { refineInputs } from '../../test/fixtures/refine-inputs';
import { refineProject } from '../../test/fixtures/refine-projects';
import { changedPointers, isTouched } from '../../test/json-pointers';
import { CHART_TYPE_METADATA } from '../chart-types/metadata';
import { applyOperation } from '../operations/apply';
import { operations } from '../operations/registry';
import type { OperationCall } from '../operations/types';
import type { StudioProject } from '../project';
import { chartOf } from '../spec-kind';
import { REFINE_CONTROLS, refineOf } from './controls';

const context = { now: () => 0, newId: () => 'round-trip-id' };
const expectedRefusals: Readonly<Record<string, string>> = {
  'bar:colors.setPalette': 'This chart has one color. Color the bars by category first.',
  'column:colors.setPalette': 'This chart has one color. Color the bars by category first.',
  'split-bars:colors.setPalette': 'This chart has one color. Color the bars by category first.',
  'lollipop:colors.setPalette': 'This chart has one color. Color the bars by category first.',
  'dot:colors.setPalette': 'This chart has one color. Color the bars by category first.',
  'split-bars:colors.setHighlight':
    'Highlight needs series or categories. Choose a Group by column in Chart type first.',
  'lollipop:colors.setSeriesColor': 'There is no Acme series in this chart.',
  'dot:colors.setSeriesColor': 'There is no Acme series in this chart.',
};

function roundTrip(project: StudioProject, call: OperationCall): StudioProject {
  const before = chartOf(project.spec);
  if (!before) throw new Error('Expected chart fixture');
  expect(Object.hasOwn(operations, call.name)).toBe(true);
  expect(Object.hasOwn(REFINE_CONTROLS, call.name)).toBe(true);
  const operation = operations[call.name];
  const parsed = operation.parse(call.input);
  const result = applyOperation(project, call, context);
  if (!result.ok) {
    const key = `${project.chartType}:${call.name}`;
    expect(Object.hasOwn(expectedRefusals, key)).toBe(true);
    expect(result).toEqual({ ok: false, reason: 'refused', message: expectedRefusals[key] });
    return project;
  }
  const after = chartOf(result.project.spec);
  if (!after) throw new Error('Operation lost the chart');
  const control = REFINE_CONTROLS[call.name];
  expect(control.read(after, parsed)).toEqual(parsed);
  const touches = control.touches(before, parsed).filter((pointer) => pointer !== '/chartType');
  expect(changedPointers(before, after).filter((pointer) => !isTouched(pointer, touches))).toEqual(
    [],
  );
  return result.project;
}

for (const { id } of CHART_TYPE_METADATA) {
  if (id === 'table') continue;
  const project = refineProject(id);
  const chart = chartOf(project.spec);
  if (!chart) {
    test(`${id}: declares its map Refine sections and keeps its geography`, () => {
      expect(refineOf(project.spec)).toEqual([
        { section: 'geography', operations: ['map.setGeography', 'map.setMatchColumns'] },
        { section: 'match', operations: ['map.assignRegion', 'map.ignorePlace'] },
        id === 'symbolMap'
          ? { section: 'symbols', operations: ['map.setSymbols'] }
          : {
              section: 'color',
              operations: ['map.setMeasure', 'map.setPalette', 'map.setColorScale'],
            },
        { section: 'readers', operations: ['map.setTooltip', 'map.setKeys', 'map.setZoom'] },
      ]);
      expect(project.geography).toEqual({
        source: { kind: 'bundled', id: 'us-states' },
        match: { columns: ['state'] },
      });
    });
    continue;
  }
  for (const section of refineOf(chart))
    for (const name of section.operations) {
      test(`${id}: ${name} is registered with a read-back control`, () => {
        expect(Object.hasOwn(operations, name)).toBe(true);
        expect(Object.hasOwn(REFINE_CONTROLS, name)).toBe(true);
      });
      for (const input of refineInputs(chart, name))
        test(`${id}: ${name} ${JSON.stringify(input)} round trips within touches`, () => {
          roundTrip(project, { name, input });
        });
    }
  const color = chart.encoding.color;
  if (color && 'field' in color)
    test.each([true, false])(
      `${id}: palette/highlight sequence, palette first %s`,
      (paletteFirst) => {
        const value = String(chart.data[0]?.[color.field]);
        const palette = { name: 'colors.setPalette', input: { scheme: 'blue' } } as const;
        const highlight = { name: 'colors.setHighlight', input: { values: [value] } } as const;
        const calls = paletteFirst ? [palette, highlight] : [highlight, palette];
        let next = project;
        for (const call of calls) next = roundTrip(next, call);
      },
    );
}

test('percent stacking preserves a value axis format on read-back', () => {
  const project = refineProject('stacked-bar');
  const chart = chartOf(project.spec);
  if (!chart?.encoding.x) throw new Error('Missing x axis');
  chart.encoding.x.axis = { format: ',.1f' };
  roundTrip(project, { name: 'mark.setStack', input: { choice: 'percent' } });
});
test('spacing round trips on a temporal column', () => {
  const project = refineProject('column');
  const chart = chartOf(project.spec);
  if (!chart?.encoding.x) throw new Error('Missing x axis');
  chart.encoding.x.type = 'temporal';
  chart.data = chart.data.map((row, index) => ({ ...row, company: `202${index}-01-01` }));
  roundTrip(project, { name: 'bars.setSpacing', input: { percent: 30 } });
});
test('line width round trips on a line without Group by', () => {
  const project = refineProject('line');
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected line chart');
  delete chart.encoding.color;
  roundTrip(project, { name: 'lines.setWidth', input: { width: 3 } });
});

test('the exact swatch and its reset both round trip through Refine', () => {
  const bars = refineProject('bar');
  const input = { ref: 'series:Acme', color: '#ff8800', preserveOthers: true };
  const name = 'colors.setSeriesColor';
  const colored = roundTrip(bars, { name, input });
  expect(roundTrip(colored, { name, input: { ...input, color: null } })).toEqual(bars);
});
