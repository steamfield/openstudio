/** Keep notes and highlights on the same rows through edits to a visible chart key. */
import type { StudioProject } from '../project';
import { chartOf } from '../spec-kind';

/**
 * Resolve a pasted swap in one pass so a replacement never renames a second anchor.
 * @throws Never.
 */
export function followEditedKey(before: StudioProject, after: StudioProject): StudioProject {
  const key = before.sourceKey;
  const chart = chartOf(after.spec);
  if (!key || !chart || before.sourceFields?.[key]?.role === 'identity') return after;
  const renamed = new Map<string, string>();
  before.source.forEach((row, index) => {
    const previous = row[key],
      next = after.source[index][key];
    if (typeof previous === 'string' && previous && typeof next === 'string' && previous !== next)
      renamed.set(previous, next);
  });
  if (!renamed.size) return after;
  const spec = { ...chart, annotations: structuredClone(chart.annotations) };
  spec.encoding = { ...chart.encoding, color: structuredClone(chart.encoding.color) };
  for (const axis of ['x', 'y'] as const) {
    const channel = spec.encoding[axis];
    if (channel?.field !== key || (channel.type !== 'nominal' && channel.type !== 'ordinal'))
      continue;
    for (const note of spec.annotations ?? []) {
      if (note.type === 'range') {
        const start = axis === 'x' ? 'x1' : 'y1',
          end = axis === 'x' ? 'x2' : 'y2';
        for (const name of [start, end] as const) {
          const value = note[name];
          if (typeof value === 'string') note[name] = renamed.get(value) ?? value;
        }
      } else {
        const value = note[axis];
        if (typeof value === 'string') note[axis] = renamed.get(value) ?? value;
      }
    }
  }
  const color = spec.encoding.color;
  if (color && 'field' in color && color.field === key && color.highlight) {
    const rename = (name: string) => renamed.get(name) ?? name;
    color.highlight =
      typeof color.highlight === 'string' ? rename(color.highlight) : color.highlight.map(rename);
  }
  return { ...after, spec };
}
