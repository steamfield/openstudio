/** Follow categorical values in chart settings. Each field has its own simultaneous rename. */
import type {
  Annotation,
  ChartSpec,
  Encoding,
  EncodingChannel,
  SequencePoint,
  SequenceSpec,
} from '@opendata-ai/openchart-core';
import { keptIndices, mergeSeriesStyles, pickedNames } from './merge-styles';
import type { StudioProject } from './project';
import { chartOf } from './spec-kind';

type Names = ReadonlyMap<string, string>;
type Changes = ReadonlyMap<string, Names>;

function renamed<T>(value: T, names: Names) {
  return typeof value === 'string' ? (names.get(value) ?? value) : value;
}

function domain(channel: EncodingChannel, names: Names, paint?: Parameters<typeof keptIndices>[2]) {
  const { scale } = channel;
  if (!scale?.domain) return;
  const { domain, range } = scale;
  if (!domain.every((value) => typeof value === 'string')) return;
  const kept = keptIndices(domain, names, paint);
  scale.domain = kept.map((i) => renamed(domain[i], names));
  if (range && range.length >= domain.length)
    scale.range = [...kept.map((i) => range[i]), ...range.slice(domain.length)];
}

function recolor(
  color: Encoding['color'],
  changes: Changes,
  project: StudioProject,
  losses: string[],
) {
  if (!color) return;
  if ('field' in color) {
    const names = changes.get(color.field);
    if (!names) return;
    const { domain: keys, range } = color.scale ?? {};
    const collision = keys && new Set(keys.map((key) => renamed(key, names))).size < keys.length;
    domain(
      color,
      names,
      collision && range && range.length >= keys.length
        ? { colors: range, picked: pickedNames(project, color), losses }
        : undefined,
    );
    const highlight = color.highlight;
    if (typeof highlight === 'string') color.highlight = renamed(highlight, names);
    else if (highlight)
      color.highlight = [...new Set(highlight.map((name) => renamed(name, names)))];
  } else if ('condition' in color) {
    const conditions = Array.isArray(color.condition) ? color.condition : [color.condition];
    const tests = conditions.map(({ test }) =>
      'field' in test && 'equal' in test ? test : undefined,
    );
    const field = tests[0]?.field;
    const names = field && changes.get(field);
    if (!names || !tests.every((test) => test?.field === field)) return;
    const kept = keptIndices(
      tests.map((test) => test?.equal),
      names,
      { colors: conditions.map((entry) => entry.value), losses },
    );
    for (const test of tests) if (test) test.equal = renamed(test.equal, names);
    if (Array.isArray(color.condition)) color.condition = kept.map((i) => conditions[i]);
  }
}

function renameAnchor(note: Annotation, axis: 'x' | 'y', names: Names) {
  if (note.type === 'range') {
    const keys = axis === 'x' ? (['x1', 'x2'] as const) : (['y1', 'y2'] as const);
    for (const key of keys) if (note[key] !== undefined) note[key] = renamed(note[key], names);
  } else if (note[axis] !== undefined) note[axis] = renamed(note[axis], names);
}

function chartDesign(
  original: Omit<ChartSpec, 'data'>,
  changes: Changes,
  project: StudioProject,
  losses: string[],
) {
  const chart = structuredClone(original);
  const { color } = chart.encoding;
  recolor(color, changes, project, losses);
  const names = color && 'field' in color && changes.get(color.field);
  if (names && chart.seriesStyles)
    chart.seriesStyles = mergeSeriesStyles(chart.seriesStyles, names, losses);
  for (const axis of ['x', 'y'] as const) {
    const channel = chart.encoding[axis];
    if (!channel) continue;
    const names = changes.get(channel.field);
    if (!names) continue;
    domain(channel, names);
    for (const view of [chart, ...Object.values(chart.overrides ?? {})]) {
      if (view.encoding?.[axis]?.field && view.encoding[axis].field !== channel.field) continue;
      for (const note of view.annotations ?? []) renameAnchor(note, axis, names);
    }
  }
  return chart;
}

function sequenceValues(sequence: SequenceSpec, changes: Changes) {
  const next = structuredClone(sequence);
  function update(predicate: SequencePoint) {
    if ('and' in predicate) return predicate.and.forEach(update);
    const names = changes.get(predicate.field);
    if (!names) return;
    if ('equal' in predicate) predicate.equal = renamed(predicate.equal, names);
    if ('oneOf' in predicate)
      predicate.oneOf = [...new Set(predicate.oneOf.map((value) => renamed(value, names)))];
  }
  for (const view of [next.intro, ...next.steps])
    if (view?.spec?.transform) update(view.spec.transform[0].filter);
  for (const note of next.annotations ?? []) if ('point' in note) update(note.point);
  return next;
}

/** Update references without rewriting authored text or copying the source rows. */
export function renameValues(
  project: StudioProject,
  changes: Changes,
  losses: string[] = [],
): StudioProject {
  if (!changes.size) return project;
  const next = { ...project };
  const chart = chartOf(project.spec);
  if (chart) {
    const { data, ...design } = chart;
    next.spec = { ...chartDesign(design, changes, project, losses), data } as ChartSpec;
  }
  if (project.tableSettings?.chart)
    next.tableSettings = {
      ...project.tableSettings,
      chart: chartDesign(project.tableSettings.chart, changes, project, losses),
    };
  if (project.refineSettings?.colors) {
    const colors = structuredClone(project.refineSettings.colors);
    recolor(colors.color, changes, project, losses);
    next.refineSettings = { ...project.refineSettings, colors };
  }
  const picked = project.refineSettings?.picked;
  const names = picked && changes.get(picked.field);
  if (picked && names)
    next.refineSettings = {
      ...next.refineSettings,
      picked: { ...picked, names: [...new Set(picked.names.map((name) => renamed(name, names)))] },
    };
  const units = project.refineSettings?.units;
  const design = chart ?? project.tableSettings?.chart;
  if (units?.annotations && design) {
    const annotations = structuredClone(units.annotations);
    for (const { note, view } of annotations) {
      for (const axis of ['x', 'y'] as const) {
        const field =
          (view && design.overrides?.[view]?.encoding?.[axis]?.field) ||
          design.encoding[axis]?.field;
        const names = field && changes.get(field);
        if (names) renameAnchor(note, axis, names);
      }
    }
    next.refineSettings = { ...next.refineSettings, units: { ...units, annotations } };
  }
  if (project.sequence) next.sequence = sequenceValues(project.sequence, changes);
  return next;
}
