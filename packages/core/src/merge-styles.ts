/** Resolve category collisions one authored choice at a time. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import type { StudioProject } from './project';
import { seriesColors } from './series-style';
import { chartOf } from './spec-kind';

type Names = ReadonlyMap<string, string>;

/** Recover old picks from the theme and scheme before Studio recorded which swatches were edited.
 * @throws Error if the engine cannot resolve the original palette.
 */
export function pickedNames(project: StudioProject, color: EncodingChannel) {
  const { domain, range, ...scale } = color.scale ?? {};
  if (!domain || !range) return new Set<string>();
  const stored = project.refineSettings?.picked;
  if (stored?.field === color.field) return new Set(stored.names);
  const chart = chartOf(project.spec) ?? project.tableSettings?.chart;
  if (!chart) return new Set<string>();
  const { highlight: _, ...unmuted } = color;
  const palette = seriesColors({
    ...chart,
    data: project.spec.data,
    encoding: { ...chart.encoding, color: { ...unmuted, scale: { ...scale, domain } } },
  } as ChartSpec);
  return new Set(domain.map(String).filter((name, i) => palette.get(name) !== range[i]));
}

/** Indices of the winning entries, preserving the order of the merged domain. */
export function keptIndices(
  values: readonly unknown[],
  names: Names,
  paint?: { picked?: Set<string>; colors: readonly unknown[]; losses: string[] },
) {
  const positions = new Map<unknown, number>();
  function priority(i: number, target: unknown) {
    const picked = paint && (!paint.picked || paint.picked.has(String(values[i])));
    return (picked ? 2 : 0) + (values[i] === target ? 1 : 0);
  }
  values.forEach((value, i) => {
    const target = typeof value === 'string' ? (names.get(value) ?? value) : value;
    const old = positions.get(target);
    if (old === undefined || priority(i, target) > priority(old, target)) positions.set(target, i);
  });
  if (paint)
    values.forEach((value, i) => {
      if (
        typeof value !== 'string' ||
        !names.has(value) ||
        (paint.picked && !paint.picked.has(value))
      )
        return;
      const target = names.get(value)!;
      const winner = positions.get(target)!;
      if (paint.colors[i] !== paint.colors[winner])
        paint.losses.push(`${target} kept its color. Removed ${paint.colors[i]} from ${value}.`);
    });
  return [...positions.values()];
}

/** A width and dash can come from different series. Only conflicting settings need a notice. */
export function mergeSeriesStyles(
  styles: NonNullable<ChartSpec['seriesStyles']>,
  names: Names,
  losses: string[],
) {
  const entries = Object.entries(styles);
  const merged = new Map(entries.filter(([name]) => !names.has(name)));
  for (const [name, style] of entries) {
    const target = names.get(name);
    if (!target) continue;
    const keep = merged.get(target);
    if (keep)
      for (const [key, label] of [
        ['lineStyle', 'line style'],
        ['strokeWidth', 'line width'],
      ] as const) {
        if (style[key] !== undefined && keep[key] !== undefined && style[key] !== keep[key])
          losses.push(
            `${target} kept its ${label} (${keep[key]}) instead of ${name}’s (${style[key]}).`,
          );
      }
    merged.set(target, { ...style, ...keep });
  }
  return Object.fromEntries(merged);
}
