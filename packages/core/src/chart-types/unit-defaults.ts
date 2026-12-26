/** Set display units and formats when building a visualization. Never reinterpret a saved spec on read. */
import type { EncodingChannel, GeoMapPointsLayer, TableSpec } from '@opendata-ai/openchart-core';
import { pointColorChannel } from '../geography/predicates';
import type { StudioProject } from '../project';
import { unitFormat } from '../reading/units';
import { axisConfigOf } from '../refine/readers';
import type { SupportedSpec } from '../spec-kind';
import { startingDecimals } from '../table/starting-decimals';
import { withStartingLayout } from '../table/starting-layout';

type Readings = StudioProject['columns'];

/**
 * The new table's columns, each with a display format when it needs one: its own, else the one
 * `previous` stored for it, else its recognized unit, else one number of decimals for the column.
 */
export function tableUnits(
  table: TableSpec,
  readings: Readings,
  previous?: TableSpec['columns'],
): TableSpec['columns'] {
  const authored = new Map(previous?.map(({ key, format }) => [key, format]));
  return table.columns.map((column) => {
    const reading = readings?.[column.key];
    const format =
      column.format ??
      authored.get(column.key) ??
      unitFormat(reading?.format) ??
      (reading?.hidden ? undefined : startingDecimals(table, column.key));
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

/**
 * Supply units once, after a build has chosen its final fields and orientation. A table's phone
 * layout is chosen again here, because the formats change how wide its cells are.
 */
export function withUnitDefaults(
  spec: SupportedSpec,
  project: Pick<StudioProject, 'columns' | 'sourceColumns'>,
  stack?: ValueStack,
): SupportedSpec {
  if ('type' in spec) {
    if (spec.type === 'table') {
      const columns = tableUnits(spec, project.columns, project.sourceColumns);
      return withStartingLayout({ ...spec, columns });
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
