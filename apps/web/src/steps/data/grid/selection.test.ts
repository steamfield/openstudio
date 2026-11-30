import { describe, expect, it } from 'vitest';
import { bounds, contains, moveFocus, selectAll } from './selection';
import type { CellAddress, CellRange } from './types';

/** Ten rows by five columns, with four rows visible at a time. */
const SIZE = { rows: 10, columns: 5, page: 4 };

function at(row: number, column: number): CellAddress {
  return { row, column };
}

/** A range over one cell. */
function single(row: number, column: number): CellRange {
  return { anchor: at(row, column), focus: at(row, column) };
}

describe('bounds', () => {
  it('gives the same rows and columns for a range drawn forward and one drawn in reverse', () => {
    const expected = { top: 1, left: 0, bottom: 4, right: 3 };
    expect(bounds({ anchor: at(1, 0), focus: at(4, 3) })).toEqual(expected);
    expect(bounds({ anchor: at(4, 3), focus: at(1, 0) })).toEqual(expected);
    expect(bounds({ anchor: at(1, 3), focus: at(4, 0) })).toEqual(expected);
  });

  it('covers one cell for a single-cell range', () => {
    expect(bounds(single(2, 3))).toEqual({ top: 2, left: 3, bottom: 2, right: 3 });
  });
});

describe('moveFocus with the arrow keys', () => {
  it.each([
    ['ArrowUp', single(4, 2)],
    ['ArrowDown', single(6, 2)],
    ['ArrowLeft', single(5, 1)],
    ['ArrowRight', single(5, 3)],
  ] as const)('%s moves one cell and collapses the selection to it', (key, expected) => {
    expect(moveFocus(single(5, 2), key, false, SIZE)).toEqual(expected);
  });

  it('moves from the focus, not the anchor, and drops the rest of the range', () => {
    const range = { anchor: at(1, 1), focus: at(3, 3) };
    expect(moveFocus(range, 'ArrowDown', false, SIZE)).toEqual(single(4, 3));
  });

  it('extends the range with Shift, keeping the anchor where it started', () => {
    const once = moveFocus(single(5, 2), 'ArrowDown', true, SIZE);
    expect(once).toEqual({ anchor: at(5, 2), focus: at(6, 2) });
    const twice = moveFocus(once, 'ArrowRight', true, SIZE);
    expect(twice).toEqual({ anchor: at(5, 2), focus: at(6, 3) });
    const back = moveFocus(twice, 'ArrowUp', true, SIZE);
    expect(back).toEqual({ anchor: at(5, 2), focus: at(5, 3) });
  });

  it.each([
    ['ArrowUp', single(0, 2), single(0, 2)],
    ['ArrowLeft', single(3, 0), single(3, 0)],
    ['ArrowDown', single(9, 2), single(9, 2)],
    ['ArrowRight', single(3, 4), single(3, 4)],
  ] as const)('%s at the edge stays on the edge cell', (key, from, expected) => {
    expect(moveFocus(from, key, false, SIZE)).toEqual(expected);
  });

  it('does not extend a range past the edge', () => {
    const range = { anchor: at(7, 1), focus: at(9, 4) };
    expect(moveFocus(range, 'ArrowDown', true, SIZE)).toEqual(range);
    expect(moveFocus(range, 'ArrowRight', true, SIZE)).toEqual(range);
  });
});

describe('moveFocus with Home, End and the page keys', () => {
  it('Home goes to the first column of the focus row and End to the last', () => {
    expect(moveFocus(single(5, 2), 'Home', false, SIZE)).toEqual(single(5, 0));
    expect(moveFocus(single(5, 2), 'End', false, SIZE)).toEqual(single(5, 4));
  });

  it('Shift+End extends the range along the row', () => {
    expect(moveFocus(single(5, 2), 'End', true, SIZE)).toEqual({
      anchor: at(5, 2),
      focus: at(5, 4),
    });
  });

  it('Page Down and Page Up move by the visible row count and keep the column', () => {
    expect(moveFocus(single(2, 3), 'PageDown', false, SIZE)).toEqual(single(6, 3));
    expect(moveFocus(single(6, 3), 'PageUp', false, SIZE)).toEqual(single(2, 3));
  });

  it('Page Down and Page Up stop at the last and first row', () => {
    expect(moveFocus(single(8, 1), 'PageDown', false, SIZE)).toEqual(single(9, 1));
    expect(moveFocus(single(1, 1), 'PageUp', false, SIZE)).toEqual(single(0, 1));
  });

  it('Shift+Page Down extends the range by the visible row count', () => {
    expect(moveFocus(single(2, 3), 'PageDown', true, SIZE)).toEqual({
      anchor: at(2, 3),
      focus: at(6, 3),
    });
  });
});

describe('selectAll', () => {
  it('spans every cell, anchored at the top left', () => {
    const range = selectAll({ rows: 10, columns: 5 });
    expect(range).toEqual({ anchor: at(0, 0), focus: at(9, 4) });
    expect(bounds(range)).toEqual({ top: 0, left: 0, bottom: 9, right: 4 });
  });
});

describe('contains', () => {
  const range = { anchor: at(4, 3), focus: at(1, 1) };

  it('is true inside a range, on its edges and corners, however it was drawn', () => {
    expect(contains(range, at(2, 2))).toBe(true);
    expect(contains(range, at(1, 3))).toBe(true);
    expect(contains(range, at(4, 1))).toBe(true);
  });

  it('is false one row or column outside each side', () => {
    expect(contains(range, at(0, 2))).toBe(false);
    expect(contains(range, at(5, 2))).toBe(false);
    expect(contains(range, at(2, 0))).toBe(false);
    expect(contains(range, at(2, 4))).toBe(false);
  });
});
