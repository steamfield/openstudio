/** Whether a source column's numeric or date reading is required by the current visualization. */
import type { Transform } from '@opendata-ai/openchart-core';
import { channelColumns } from '../channel-columns';
import { pointsShareMapRows } from '../geography/predicates';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { summarizeTransform } from '../recipe/summarize';
import { transformReads, transformWrites } from '../recipe/transforms';
import { chartColumns } from '../shipped-data';
import { chartOf, mapOf } from '../spec-kind';

/** Reads channel metadata, including conditional channels, without a second list of channel names. */
function typedChannels(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(typedChannels);
  if (!isPlainObject(value)) return [];
  const fields =
    value.type === 'quantitative' || value.type === 'temporal' ? channelColumns(value, true) : [];
  return [...fields, ...Object.values(value).flatMap(typedChannels)];
}

/** Follows typed outputs back to their inputs, using the transform registry's numeric requirements. */
function requireInputs(required: Set<string>, transforms: readonly Transform[]): void {
  for (const transform of [...transforms].reverse()) {
    for (const write of transformWrites(transform)) {
      if (required.delete(write.name) && write.field) required.add(write.field);
    }
    for (const read of transformReads(transform, 'transform')) {
      if (read.used && (read.numeric || read.numericOrDate)) required.add(read.field);
    }
  }
}

/**
 * True when reading this column as text would conflict with a plotted channel or a numeric
 * recipe input. Uses the same column and transform readers as the used-by-chart check.
 * Tables without numeric recipe inputs can keep the text reading.
 */
export function columnRequiresTypedValues(project: StudioProject, column: string): boolean {
  const chart = chartOf(project.spec);
  const map = mapOf(project.spec);
  const used = new Set(chartColumns(project.spec));
  const transforms = chart?.transform ?? [];
  const written = new Set(
    transforms.flatMap((transform) => transformWrites(transform).map(({ name }) => name)),
  );
  const channels = chart
    ? [chart.encoding, chart.overrides]
    : map
      ? [map.encoding, pointsShareMapRows(map) ? map.points : undefined]
      : [];
  const required = new Set([
    ...channels.flatMap(typedChannels).filter((field) => used.has(field) || written.has(field)),
    ...typedChannels(chart?.overrides),
  ]);
  for (const [field, metadata] of Object.entries(project.spec.fields ?? {})) {
    if (!required.has(field) || !metadata.interval) continue;
    required.add(metadata.interval.lower);
    required.add(metadata.interval.upper);
  }
  requireInputs(required, transforms);
  for (const step of [...project.recipe].reverse()) {
    if (step.kind === 'derive') requireInputs(required, [step.transform]);
    else if (step.kind === 'summarize') {
      requireInputs(required, summarizeTransform(step, project.source).transforms);
      if (step.period) required.add(step.period.field);
    } else if (step.kind === 'stack' && required.delete(step.value)) {
      for (const field of step.columns) required.add(field);
    }
  }
  return required.has(column);
}
