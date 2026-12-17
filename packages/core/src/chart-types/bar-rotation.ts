/** Keep field-based edits attached to the same data when bars change orientation. */
import type { Annotation, ChartSpec, DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';

/** Remap sort references to the opposite axis, keeping field, name and custom orders intact. */
export function swappedSort(channel: EncodingChannel | undefined): EncodingChannel | undefined {
  if (!channel) return channel;
  const sort = channel.sort;
  if (sort === 'x' || sort === '-x') return { ...channel, sort: sort === 'x' ? 'y' : '-y' };
  if (sort === 'y' || sort === '-y') return { ...channel, sort: sort === 'y' ? 'x' : '-x' };
  return channel;
}

function rotatedNote(note: Annotation): Annotation {
  if (note.type === 'text') return { ...note, x: note.y, y: note.x };
  if (note.type === 'refline') {
    const { x, y, ...rest } = note;
    return { ...rest, ...(x !== undefined && { y: x }), ...(y !== undefined && { x: y }) };
  }
  const { x1, x2, y1, y2, ...rest } = note;
  return {
    ...rest,
    ...(x1 !== undefined && { y1: x1 }),
    ...(x2 !== undefined && { y2: x2 }),
    ...(y1 !== undefined && { x1: y1 }),
    ...(y2 !== undefined && { x2: y2 }),
  };
}

function categoryColor(before: ChartSpec, category: string, rows: readonly DataRow[]) {
  const color = before.encoding.color;
  if (!color || !('field' in color) || color.field !== category) return;
  if (!color.highlight) return color;
  const names = new Set(
    rows.flatMap((row) => (row[category] == null ? [] : [String(row[category])])),
  );
  const values = typeof color.highlight === 'string' ? [color.highlight] : color.highlight;
  const kept = values.filter((name) => names.has(name));
  if (kept.length === values.length) return color;
  if (kept.length) return { ...color, highlight: kept };
  const { highlight: _highlight, ...rest } = color;
  return color.scale ? rest : undefined;
}

/** Rotate only Bar and Column. A changed measure invalidates the old value sort and anchors. */
export function barRotation(before: ChartSpec, after: ChartSpec, rows: readonly DataRow[]) {
  const from = deriveChartType(before);
  const to = deriveChartType(after);
  if (!((from === 'bar' && to === 'column') || (from === 'column' && to === 'bar'))) return;
  const { x, y } = after.encoding;
  if (!x || !y) return;
  const category = to === 'column' ? 'x' : 'y';
  const encoding = { ...after.encoding };
  if (before.encoding.x?.field !== y.field || before.encoding.y?.field !== x.field) {
    const channel = encoding[category];
    if (channel && ['x', '-x', 'y', '-y'].includes(String(channel.sort))) {
      const { sort: _sort, ...rest } = channel;
      encoding[category] = rest;
    }
    return { encoding, annotations: [] };
  }
  encoding.x = swappedSort(x);
  encoding.y = swappedSort(y);
  encoding.color = categoryColor(before, category === 'x' ? x.field : y.field, rows);
  return { encoding, annotations: before.annotations?.map(rotatedNote) };
}
