/**
 * The Refine settings a generated chart carries. For a chart type, the settings its Refine tab
 * offers (from the gallery metadata) are filtered to the ones this file knows a valid call for,
 * and the seed picks a few, so charts of one type differ the way authored charts do.
 */
import type { Faker } from '@faker-js/faker';
import { chartTypeMetadata } from '../../src/chart-types/metadata';
import type { GalleryTypeId } from '../../src/chart-types/types';
import type { OperationCall, OperationName } from '../../src/operations/types';
import type { GeneratedTable } from './table-core';

/** What a setting's call is built from. */
interface Subject {
  faker: Faker;
  /** The axis the values run along, when the type has axes. */
  valuesAxis: 'x' | 'y' | undefined;
  /** The axis the labels run along, when the type has axes. */
  labelsAxis: 'x' | 'y' | undefined;
  table: GeneratedTable;
  /** Whether the chart splits its marks into series, which one color for all would merge. */
  grouped: boolean;
}

type Setting = (subject: Subject) => OperationCall[];

const BRAND_COLORS = ['#1b6ca8', '#b3412c', '#2b7a4b', '#7a4fa3', '#c27c0e'];

/** One call per setting this file can make; a setting that needs its own prior call lists both. */
const SETTINGS: Partial<Record<OperationName, Setting>> = {
  'axis.setTitle': ({ valuesAxis, table }) => {
    if (!valuesAxis) return [];
    const heading = table.roles.values?.[0] ?? table.columns[table.columns.length - 1];
    return [{ name: 'axis.setTitle', input: { axis: valuesAxis, title: heading } }];
  },
  'axis.setFormat': ({ valuesAxis }) =>
    valuesAxis ? [{ name: 'axis.setFormat', input: { axis: valuesAxis, format: ',.0f' } }] : [],
  'axis.setZeroBaseline': ({ valuesAxis }) =>
    valuesAxis
      ? [{ name: 'axis.setZeroBaseline', input: { axis: valuesAxis, choice: 'true' } }]
      : [],
  'axis.setGrid': ({ labelsAxis }) =>
    labelsAxis ? [{ name: 'axis.setGrid', input: { axis: labelsAxis, choice: 'off' } }] : [],
  'colors.setSingleColor': ({ faker, grouped }) =>
    grouped
      ? []
      : [
          {
            name: 'colors.setSingleColor',
            input: { color: faker.helpers.arrayElement(BRAND_COLORS) },
          },
        ],
  'labels.setDataLabels': () => [{ name: 'labels.setDataLabels', input: { choice: 'all' } }],
  'labels.setFormat': () => [
    { name: 'labels.setDataLabels', input: { choice: 'all' } },
    { name: 'labels.setFormat', input: { format: ',.0f' } },
  ],
  'bars.setSpacing': ({ faker }) => [
    { name: 'bars.setSpacing', input: { percent: faker.number.int({ min: 10, max: 40 }) } },
  ],
  'sorting.setOrder': ({ labelsAxis, table }) =>
    labelsAxis && table.kind !== 'timeSeries'
      ? [{ name: 'sorting.setOrder', input: { axis: labelsAxis, by: 'value', descending: true } }]
      : [],
  'legend.setShown': () => [{ name: 'legend.setShown', input: { choice: 'on' } }],
  'lines.setWidth': ({ faker }) => [
    { name: 'lines.setWidth', input: { width: faker.number.int({ min: 2, max: 4 }) } },
  ],
  'lines.setPoints': () => [{ name: 'lines.setPoints', input: { choice: 'endpoints' } }],
  'labels.setEndpointLabels': () => [{ name: 'labels.setEndpointLabels', input: { choice: 'on' } }],
  'map.setTooltip': ({ table }) => [
    { name: 'map.setTooltip', input: { fields: table.columns.slice(0, 2) } },
  ],
  'map.setColorScale': ({ faker }) => [
    {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: faker.number.int({ min: 4, max: 6 }) },
    },
  ],
};

/**
 * Up to `count` Refine settings for a chart type, as operation calls in a valid order. A type
 * with none of the known settings (a table) gets none.
 */
export function refineCalls(
  type: GalleryTypeId,
  faker: Faker,
  table: GeneratedTable,
  count: number,
): OperationCall[] {
  const metadata = chartTypeMetadata(type);
  if (!metadata) return [];
  const channels = metadata.channels;
  const axisOf = (channel: string | undefined) =>
    channel === 'x' || channel === 'y' ? channel : undefined;
  const subject: Subject = {
    faker,
    valuesAxis: axisOf(channels.values),
    labelsAxis: axisOf(channels.labels),
    table,
    grouped: metadata.roles.some(({ id }) => id === 'groupBy' && table.roles.groupBy?.length),
  };
  const offered = metadata.refine
    .flatMap((section) => section.operations as readonly OperationName[])
    .filter((name) => SETTINGS[name]);
  return faker.helpers
    .arrayElements(offered, Math.min(count, offered.length))
    .flatMap((name) => SETTINGS[name]?.(subject) ?? []);
}
