/** A canvas edit becomes one `canvas.edit` call aimed at the part it names, or none. */
import type { EditTransaction } from '@opendata-ai/openchart-core';
import { describe, expect, test } from 'vitest';
import { rates } from '../test/fixtures/phase-3-projects';
import { canvasEditCall } from './canvas-edit';
import { ANNOTATION_APPEND_PATH } from './edit';
import type { SupportedSpec } from './spec-kind';

const withNotes = (ids: (string | undefined)[]): SupportedSpec =>
  ({
    ...structuredClone(rates),
    annotations: ids.map((id) => ({ type: 'text', x: '2024-01-01', y: 0.3, text: 'Peak', id })),
  }) as SupportedSpec;

const move: EditTransaction = {
  ops: [{ op: 'set', path: '/annotations/0/offset', value: { dx: 4, dy: -8 } }],
};

describe('canvasEditCall', () => {
  test('aims an edit of a note at that note, without asking for an id', () => {
    const ids: string[] = [];
    const edit = canvasEditCall(
      withNotes(['peak']),
      { type: 'annotation', index: 0, path: '/annotations/0' },
      move,
      () => {
        ids.push('asked');
        return 'unused';
      },
    );
    expect(edit).toEqual({
      call: { name: 'canvas.edit', input: { target: 'annotation:peak', transaction: move } },
      target: { kind: 'annotation', id: 'peak' },
      appendedToBase: false,
    });
    expect(ids).toEqual([]);
  });

  test('gives a note the edit appends a fresh id', () => {
    const add: EditTransaction = {
      ops: [{ op: 'add', path: ANNOTATION_APPEND_PATH, value: { type: 'refline', y: 0.3 } }],
    };
    expect(
      canvasEditCall(
        withNotes([]),
        { type: 'annotation', index: 0, path: ANNOTATION_APPEND_PATH },
        add,
        () => 'new-note',
      ),
    ).toEqual({
      call: { name: 'canvas.edit', input: { target: 'annotation:new-note', transaction: add } },
      target: { kind: 'annotation', id: 'new-note' },
      appendedToBase: true,
    });
  });

  test('a compact append gets a fresh id without selecting a base note', () => {
    const path = '/overrides/compact/annotations/-';
    const add: EditTransaction = { ops: [{ op: 'add', path, value: { type: 'refline', y: 0.3 } }] };
    expect(
      canvasEditCall(
        { ...rates, overrides: { compact: { annotations: [] } } },
        { type: 'annotation', index: 0, path },
        add,
        () => 'compact-note',
      ),
    ).toEqual({
      call: { name: 'canvas.edit', input: { target: 'annotation:compact-note', transaction: add } },
      target: { kind: 'annotation', id: 'compact-note' },
      appendedToBase: false,
    });
  });

  test.each([
    { name: 'a note without an id', ids: [undefined] },
    { name: 'a note whose id another note repeats', ids: ['peak', 'peak'] },
  ])('records nothing for $name', ({ ids }) => {
    expect(
      canvasEditCall(
        withNotes(ids),
        { type: 'annotation', index: 0, path: '/annotations/0' },
        move,
        () => 'unused',
      ),
    ).toBeNull();
  });
});
