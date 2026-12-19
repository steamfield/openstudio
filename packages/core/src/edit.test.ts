/** Canvas placement accepts notes and rewrites temporal anchors through the field domain. */
import type { Annotation } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { rates } from '../test/fixtures/phase-3-projects';
import { ANNOTATION_APPEND_PATH, applyCanvasEdit } from './edit';

test.each([
  { type: 'range', x1: '2008', x2: '2009', label: '' },
  { type: 'refline', y: 5 },
] as const)('accepts canvas placement $type', (note) => {
  const chart = structuredClone(rates);
  const edited = applyCanvasEdit(
    chart,
    { kind: 'annotation', id: 'placed' },
    { ops: [{ op: 'add', path: ANNOTATION_APPEND_PATH, value: note }] },
  );
  expect(edited).toEqual({ ...chart, annotations: [{ ...note, id: 'placed' }] });
});
test.each([{ type: 'range' }, { type: 'range', x1: '2008' }])(
  'refuses incomplete range %j',
  (value) => {
    expect(() =>
      applyCanvasEdit(
        structuredClone(rates),
        { kind: 'annotation', id: 'placed' },
        { ops: [{ op: 'add', path: ANNOTATION_APPEND_PATH, value }] },
      ),
    ).toThrow('A range needs a start and an end.');
  },
);
test('empty text remains refused', () => {
  expect(() =>
    applyCanvasEdit(
      structuredClone(rates),
      { kind: 'annotation', id: 'placed' },
      {
        ops: [
          {
            op: 'add',
            path: ANNOTATION_APPEND_PATH,
            value: { type: 'text', x: '2008', y: 5, text: '' },
          },
        ],
      },
    ),
  ).toThrow('Enter text to add a note on the canvas.');
});
test('range x1 writes convert epoch anchors like text anchors', () => {
  const note: Annotation = { id: 'range', type: 'range', x1: '2023-01-01', x2: '2024-01-01' };
  const chart = { ...structuredClone(rates), annotations: [note] };
  const edited = applyCanvasEdit(
    chart,
    { kind: 'annotation', id: 'range' },
    {
      ops: [
        {
          op: 'set',
          path: '/annotations/0/x1',
          value: Date.parse('2023-06-01'),
          expect: { id: 'range' },
        },
      ],
    },
  );
  expect(edited).toEqual({ ...chart, annotations: [{ ...note, x1: '2023-06-01T00:00:00.000Z' }] });
});
