/** Shared typed anchors and note identity contracts. */
import { expect, it } from 'vitest';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { newProject } from '../project';
import {
  anchorOf,
  anchorText,
  findNote,
  noteAxes,
  noteLabel,
  readAnnotationRef,
  requireChart,
} from './annotation-input';

it('reads typed anchors without losing category or date values', () => {
  expect(anchorOf(rates, 'x', '2024-01-01')).toBe('2024-01-01');
  expect(anchorOf(rates, 'y', ' 0.3 ')).toBe(0.3);
  expect(() => anchorOf(rates, 'y', '')).toThrow('Enter an anchor value.');
  expect(() => anchorOf(rates, 'y', 'many')).toThrow('Use a numeric anchor on a numeric axis.');
});
it('requires a chart and an annotation reference', () => {
  expect(requireChart(newProject(rates))).toEqual(rates);
  expect(() => requireChart(newProject(ratesTable))).toThrow('This edit requires a chart.');
  expect(readAnnotationRef({ ref: 'annotation:a' })).toEqual({ kind: 'annotation', id: 'a' });
  expect(() => readAnnotationRef({ ref: 'legend' })).toThrow('“ref” must name an annotation.');
});
it('formats note names and typed anchors', () => {
  expect([noteLabel(''), noteLabel('Peak')]).toEqual(['the note', 'the note “Peak”']);
  expect([anchorText('2021-03-01T00:00:00.000Z'), anchorText(300), anchorText('West')]).toEqual([
    '2021-03-01',
    '300',
    'West',
  ]);
});
it('keeps date-like category names and malformed datetimes intact', () => {
  const categories = ['2021-03-01Total', '2021-03-01T00:00:00Z-extra', '2021-03-01T25:00:00Z'];
  expect(categories.map(anchorText)).toEqual(categories);
});
it('finds exactly one note at its current index', () => {
  const note = { id: 'a', type: 'refline' as const, y: 1 };
  expect(findNote({ ...rates, annotations: [{ ...note, id: 'b' }, note] }, 'a')).toEqual({
    note,
    index: 1,
  });
  expect(() => findNote(rates, 'missing')).toThrow(
    'There is no note with id “missing” in this chart.',
  );
  expect(() => findNote({ ...rates, annotations: [note, note] }, 'a')).toThrow(
    'More than one note has the id “a”.',
  );
});
it('chooses typed note axes by numeric and temporal priority', () => {
  expect(noteAxes(rates)).toEqual({ line: 'y', range: 'x' });
  expect(
    noteAxes({
      ...rates,
      encoding: {
        x: { field: 'Rate', type: 'quantitative' },
        y: { field: 'Company', type: 'nominal' },
      },
    }),
  ).toEqual({ line: 'x', range: 'x' });
  expect(
    noteAxes({
      ...rates,
      encoding: {
        x: { field: 'Company', type: 'nominal' },
        y: { field: 'Year', type: 'temporal' },
      },
    }),
  ).toEqual({ range: 'y' });
  expect(
    noteAxes({
      ...rates,
      encoding: {
        x: { field: 'Company', type: 'nominal' },
        y: { field: 'Region', type: 'nominal' },
      },
    }),
  ).toEqual({});
});
