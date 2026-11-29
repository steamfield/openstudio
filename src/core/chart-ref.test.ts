import { expect, it } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { rates, ratesTable } from '../test/fixtures/phase-3-projects';
import {
  type ChartRef,
  formatRef,
  parseRef,
  refFromElement,
  refFromObservation,
  refLabel,
} from './chart-ref';
import { newProject } from './project';

it.each<[string, ChartRef]>([
  ['chrome:title', { kind: 'chrome', key: 'title' }],
  ['axis:x', { kind: 'axis', axis: 'x' }],
  ['axis:y', { kind: 'axis', axis: 'y' }],
  ['series:A: B', { kind: 'series', name: 'A: B' }],
  ['series:', { kind: 'series', name: '' }],
  ['annotation:annotation-2', { kind: 'annotation', id: 'annotation-2' }],
  ['legend', { kind: 'legend' }],
  ['column:Rate', { kind: 'column', field: 'Rate' }],
  ['observation:row-1', { kind: 'observation', id: 'row-1' }],
  ['observation:row-1@Acme', { kind: 'observation', id: 'row-1', series: 'Acme' }],
  ['observation:row-1@', { kind: 'observation', id: 'row-1', series: '' }],
  [
    'observation:string:a%40b%2540@R%40D',
    { kind: 'observation', id: 'string:a@b%40', series: 'R@D' },
  ],
])('round-trips the stable reference %s', (text, ref) => {
  expect(formatRef(ref)).toBe(text);
  expect(parseRef(text)).toEqual(ref);
});

const withNotes = {
  ...rates,
  annotations: [
    { type: 'text' as const, id: 'earlier', x: '2023-01-01', y: 0.2, text: 'Earlier' },
    { type: 'text' as const, id: 'peak', x: '2024-01-01', y: 0.3, text: 'Peak' },
  ],
};

it('resolves the index of a note to its authored id', () => {
  expect(refFromElement({ type: 'annotation', index: 1 }, withNotes)).toEqual({
    kind: 'annotation',
    id: 'peak',
  });
  expect(refFromElement({ type: 'annotation', index: 2 }, withNotes)).toBeNull();
});

it('gives no reference to a note whose id another note repeats', () => {
  const repeated = {
    ...withNotes,
    annotations: withNotes.annotations.map((note) => ({ ...note, id: 'note' })),
  };
  expect(refFromElement({ type: 'annotation', index: 1 }, repeated)).toBeNull();
});

const stockSpec = referencePatterns.find(({ id }) => id === 'table')?.spec;
if (!stockSpec || !('type' in stockSpec) || stockSpec.type !== 'table')
  throw new Error('Expected the stock table sample.');

it('refers to a table header the canvas selects by its data field, not its heading', () => {
  // The third column shows the price field under the heading "Price".
  expect(refFromElement({ type: 'column', key: 'price', index: 2 }, stockSpec)).toEqual({
    kind: 'column',
    field: 'price',
  });
});

it('preserves the observation id and series from the reader', () => {
  expect(refFromObservation({ observation: 'row-1', series: 'Acme', persistent: true })).toEqual({
    kind: 'observation',
    id: 'row-1',
    series: 'Acme',
  });
});

it.each<[ChartRef, ReturnType<typeof newProject>, string]>([
  [{ kind: 'chrome', key: 'title' }, newProject(rates), 'the title'],
  [{ kind: 'series', name: 'Acme' }, newProject(rates), 'the Acme series'],
  [{ kind: 'series', name: '' }, newProject(rates), 'the blank series'],
  [{ kind: 'annotation', id: 'peak' }, newProject(withNotes), 'the note “Peak”'],
  [{ kind: 'column', field: 'Rate' }, newProject(ratesTable), 'the Rate column'],
  [
    { kind: 'annotation', id: 'target' },
    newProject({
      ...rates,
      annotations: [{ type: 'refline' as const, id: 'target', y: 0.25, label: 'Target' }],
    }),
    'the note “Target”',
  ],
])('names an authored $kind for an undo label', (ref, project, label) => {
  expect(refLabel(ref, project)).toBe(label);
});

it.each([
  '',
  'chrome:heading',
  'axis:z',
  'annotation:',
  'column:',
  'chrome:',
  'observation:@Acme',
  'observation:a@b@c',
  'chart',
])('refuses %j, which names no part of the chart', (text) => {
  expect(() => parseRef(text)).toThrow(`“${text}” is not a reference to a part of the chart.`);
});
