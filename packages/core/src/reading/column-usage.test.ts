import { expect, test } from 'vitest';
import { newProject } from '../project';
import { columnRequiresTypedValues } from './column-usage';

const point = (type: 'quantitative' | 'nominal' = 'quantitative') =>
  newProject(
    /* Keep the imported channels and metadata that this test reads. */ {
      data: [{ Rate: 8.1, Value: 10 }],
      fields: { Rate: { type: 'number' }, Value: { type: 'number' } },
      mark: 'point',
      encoding: { x: { field: 'Rate', type }, y: { field: 'Value', type: 'quantitative' } },
    },
  );

test('A quantitative channel needs the numeric reading', () => {
  expect(columnRequiresTypedValues(point(), 'Rate')).toBe(true);
});

test('A categorical channel can read its numeric labels as text', () => {
  const project = point('nominal');
  expect(columnRequiresTypedValues(project, 'Rate')).toBe(false);
});

test('An unplotted column can read as text', () => {
  expect(columnRequiresTypedValues(point(), 'Note')).toBe(false);
});

test('A numeric derived input needs its reading even when only its output is plotted', () => {
  const project = point('nominal');
  project.recipe = [
    {
      id: 'derive',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { field: 'Rate', op: '*', value: 2 }, as: 'Double' },
    },
  ];
  expect(columnRequiresTypedValues(project, 'Rate')).toBe(true);
});

test('Plotted interval bounds need numbers too', () => {
  // Keep the imported channels and metadata that this test reads.
  const project = newProject({
    data: [{ Rate: 8.1, Lower: 7, Upper: 9, Value: 10 }],
    fields: { Rate: { type: 'number', interval: { lower: 'Lower', upper: 'Upper' } } },
    mark: 'point',
    encoding: {
      x: { field: 'Rate', type: 'quantitative' },
      y: { field: 'Value', type: 'quantitative' },
    },
  });
  expect(
    ['Rate', 'Lower', 'Upper'].map((column) => columnRequiresTypedValues(project, column)),
  ).toEqual([true, true, true]);
});

test('A temporal channel keeps its date reading', () => {
  // Keep the imported channels and metadata that this test reads.
  const project = newProject({
    data: [{ Day: '2024-03-01', Value: 10 }],
    fields: { Day: { type: 'date' }, Value: { type: 'number' } },
    mark: 'line',
    encoding: {
      x: { field: 'Day', type: 'temporal' },
      y: { field: 'Value', type: 'quantitative' },
    },
  });
  expect(columnRequiresTypedValues(project, 'Day')).toBe(true);
});
