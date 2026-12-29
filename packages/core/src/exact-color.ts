/** Checks what a proposed color edit draws in both themes. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { sameJson } from './document';
import { categoryField } from './series-style';

function renderedColors(chart: ChartSpec, darkMode: boolean) {
  const channel = chart.encoding.color;
  const field =
    channel && 'field' in channel && channel.type !== 'quantitative'
      ? channel.field
      : categoryField(chart);
  if (!field) return;
  const { marks } = compileChart(structuredClone(chart), {
    width: 1280,
    height: 720,
    darkMode,
    onWarn: () => {},
  });
  if (!marks.length) return;
  const colors = [];
  for (const mark of marks) {
    const datum = Array.isArray(mark.data) ? mark.data[0] : mark.data;
    const paint = mark.type === 'line' ? mark.stroke : 'fill' in mark ? mark.fill : undefined;
    if (!datum || !Object.hasOwn(datum, field) || paint == null) return;
    colors.push({
      name: String(datum[field] ?? ''),
      paint,
      opacity: 'opacity' in mark ? mark.opacity : undefined,
    });
  }
  return colors;
}

/**
 * Returns true when unselected marks change or their colors cannot be verified.
 * A requested fill also has to reach the selected marks in both themes.
 * @throws Never. A failed compilation requires review.
 */
export function otherMarksChange(
  before: ChartSpec,
  after: ChartSpec,
  names: readonly string[],
  requestedFill?: string,
): boolean {
  const selected = new Set(names);
  const keep = ({ name }: { name: string }) => !selected.has(name);
  try {
    for (const darkMode of [false, true]) {
      const original = renderedColors(before, darkMode);
      const edited = renderedColors(after, darkMode);
      if (!original || !edited || original.length !== edited.length) return true;
      if (!sameJson(original.filter(keep), edited.filter(keep))) return true;
      if (
        requestedFill &&
        !edited.some(({ name, paint }) => selected.has(name) && paint === requestedFill)
      )
        return true;
    }
  } catch {
    // A proposal the renderer cannot draw needs the same review as a visible change.
    return true;
  }
  return false;
}
