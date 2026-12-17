/** Set display units when building a visualization. Never reinterpret a saved spec on read. */
import type { EncodingChannel, GeoMapPointsLayer, TableSpec } from '@opendata-ai/openchart-core';
import { pointColorChannel } from '../geography/predicates';
import type { StudioProject } from '../project';
import { unitFormat } from '../reading/units';
import { axisConfigOf } from '../refine/readers';
import type { SupportedSpec } from '../spec-kind';

type Readings = StudioProject['columns'];

/** Add a recognized unit to each new table column unless it already has a display format. */
export function tableUnits(
  columns: TableSpec['columns'],
  readings: Readings,
  previous?: TableSpec['columns'],
): TableSpec['columns'] {
  const authored = new Map(previous?.map(({ key, format }) => [key, format]));
  return columns.map((column) => {
    const format =
      column.format ?? authored.get(column.key) ?? unitFormat(readings?.[column.key]?.format);
    return format ? { ...column, format } : column;
  });
}

/** A shared Value axis can only advertise a unit common to every series. */
function sharedFormat(readings: Readings, fields: readonly string[]): string | undefined {
  const formats = fields.map((field) => unitFormat(readings?.[field]?.format));
  return formats.every((format) => format === formats[0]) ? formats[0] : undefined;
}

/** A stack reuses its Value field name even when its source columns change. */
interface ValueStack {
  value: string;
  columns: readonly string[];
  previous?: readonly string[];
}

/** Apply the reading only to quantitative channels, leaving authored formats in charge. */
export function channelUnits(
  channel: EncodingChannel,
  readings: Readings,
  stack?: ValueStack,
): EncodingChannel {
  if (channel.type !== 'quantitative' || axisConfigOf(channel).format) return channel;
  const { format, ...base } = channel;
  if (stack && channel.field === stack.value) {
    if (format && format !== sharedFormat(readings, stack.previous ?? [])) return channel;
    const next = sharedFormat(readings, stack.columns);
    return next ? { ...base, format: next } : base;
  }
  const unit = unitFormat(readings?.[channel.field]?.format);
  return !format && unit ? { ...channel, format: unit } : channel;
}

/** Only use source readings for symbols built from the project's own rows. */
export function symbolUnits(points: GeoMapPointsLayer, readings: Readings): GeoMapPointsLayer {
  const color = pointColorChannel(points);
  return {
    ...points,
    ...(points.size && { size: channelUnits(points.size, readings) }),
    ...(color && { color: channelUnits(color, readings) }),
  };
}

/** Supply units once, after a build has chosen its final fields and orientation. */
export function withUnitDefaults(
  spec: SupportedSpec,
  project: Pick<StudioProject, 'columns' | 'sourceColumns'>,
  stack?: ValueStack,
): SupportedSpec {
  if ('type' in spec) {
    if (spec.type === 'table') {
      return { ...spec, columns: tableUnits(spec.columns, project.columns, project.sourceColumns) };
    }
    if (spec.points && !spec.encoding.color)
      return { ...spec, points: symbolUnits(spec.points, project.columns) };
    const { color } = spec.encoding;
    return color
      ? { ...spec, encoding: { ...spec.encoding, color: channelUnits(color, project.columns) } }
      : spec;
  }
  const next = { ...spec };
  next.encoding = { ...spec.encoding };
  for (const key of ['x', 'y', 'x2', 'theta', 'size'] as const) {
    const channel = spec.encoding[key];
    if (channel && 'field' in channel)
      next.encoding[key] = channelUnits(channel, project.columns, stack);
  }
  return next;
}
