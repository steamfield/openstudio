/** Builds chart spec and encoding changes for the Refine operations. */

import type { ChartSpec, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import {
  assertCompositionObservations,
  encodingRows,
  RepeatedObservationsError,
} from '../composition';
import { itemNoun } from '../refine/orientation';
import { axisConfigOf } from '../refine/readers';
import { AXIS_NAMES, type Axis } from './axes';
import { OperationInputError, OperationRefusedError } from './types';

const ROLE_KEYS = ['x', 'y', 'color', 'facet', 'row', 'column'] as const;

function roles(encoding: Encoding) {
  return ROLE_KEYS.map((key) => {
    const channel = encoding[key];
    return channel && 'field' in channel ? [channel.field, channel.type] : null;
  });
}

/**
 * Checks observation identities when a field role or type changes, then sets the encoding.
 * @throws {OperationRefusedError} When the new roles cannot draw the observations.
 * @throws {Error} When chart transforms fail to prepare the observations.
 */
export function checkedEncoding(chart: ChartSpec, encoding: Encoding): ChartSpec {
  if (JSON.stringify(roles(encoding)) !== JSON.stringify(roles(chart.encoding))) {
    const rows = encodingRows(chart);
    try {
      assertCompositionObservations(markOf(chart), encoding, rows);
    } catch (cause) {
      if (!(cause instanceof Error)) throw cause;
      // Refine offers no repeat fixes, so its sentence names what the author can do instead.
      const message =
        cause instanceof RepeatedObservationsError ? cause.messageWithoutFixes : cause.message;
      throw new OperationRefusedError(message, { cause });
    }
  }
  return { ...chart, encoding } as ChartSpec;
}

/** @throws OperationRefusedError When amount units would be applied to shares. */
export function requireAmountAffixes(
  channel: EncodingChannel | undefined,
  prefix?: string,
  suffix?: string,
) {
  if (channel?.stack === 'normalize' && (prefix || suffix))
    throw new OperationRefusedError('Switch out of Percent to add a prefix or suffix.');
}

/** Sets the title while preserving the other axis settings. @throws Never. */
export function withAxisTitle(channel: EncodingChannel, title: string): EncodingChannel {
  return { ...channel, axis: { ...axisConfigOf(channel), title } };
}

/** Shows the default axis or hides it. @throws Never. */
export function withAxisShown(channel: EncodingChannel, shown: boolean): EncodingChannel {
  return { ...channel, axis: shown ? axisConfigOf(channel) : false };
}

/** Sets the value and axis formats together, or leaves both automatic. @throws Never. */
export function withAxisFormat(
  channel: EncodingChannel,
  format: string | undefined,
): EncodingChannel {
  return { ...channel, format, axis: { ...axisConfigOf(channel), format } };
}

/** Sets whether the axis includes zero, leaving it to the chart for automatic. @throws Never. */
export function withZeroBaseline(
  channel: EncodingChannel,
  choice: 'auto' | 'true' | 'false',
): EncodingChannel {
  return {
    ...channel,
    scale: { ...channel.scale, zero: choice === 'auto' ? undefined : choice === 'true' },
  };
}

/** Sets the field for the quantitative end of a horizontal interval. @throws Never. */
export function withIntervalEndpoint(chart: ChartSpec, endpoint: EncodingChannel): Encoding {
  return { ...chart.encoding, x2: endpoint };
}

/** Sets endpoint visibility while retaining the authored label options. @throws Never. */
export function withEndpointLabels(chart: ChartSpec, choice: 'auto' | 'on' | 'off'): ChartSpec {
  const { endpointLabels } = chart;
  if (typeof endpointLabels !== 'object' || !endpointLabels)
    return { ...chart, endpointLabels: choice === 'auto' ? undefined : choice === 'on' };
  const existing = { ...endpointLabels };
  if (choice === 'auto') delete existing.show;
  else existing.show = choice === 'on';
  return { ...chart, endpointLabels: Object.keys(existing).length ? existing : undefined };
}

/** Sets label density while retaining the authored options when labels are shown. @throws Never. */
export function withDataLabels(
  chart: ChartSpec,
  choice: 'auto' | 'none' | 'all' | 'endpoints',
): ChartSpec {
  const existing = typeof chart.labels === 'object' ? chart.labels : undefined;
  return { ...chart, labels: { ...existing, density: choice } };
}

/** Sets or clears the categorical color or panel field. @throws Never. */
export function withNominalField(
  chart: ChartSpec,
  key: 'color' | 'facet',
  field: string,
): Encoding {
  const encoding = { ...chart.encoding };
  if (field) encoding[key] = { field, type: 'nominal' };
  else delete encoding[key];
  return encoding;
}

/** A category order requested through Refine. @throws Never. */
export interface SortOrder {
  axis: Axis;
  by: 'data' | 'value' | 'name' | 'manual';
  descending: boolean;
  order?: string[];
}

/** Builds category sorting without changing any other channel settings.
 * @throws OperationRefusedError When the axis is not categorical or has a fixed domain.
 * @throws OperationInputError When a manual order omits or repeats a category.
 * @throws Error When chart transforms cannot prepare observations.
 */
export function withSortOrder(chart: ChartSpec, input: SortOrder): ChartSpec {
  const { axis, by, descending, order } = input;
  const channel = chart.encoding[axis];
  if (!channel || (channel.type !== 'nominal' && channel.type !== 'ordinal'))
    throw new OperationRefusedError(
      `Category sorting requires a category field on the ${AXIS_NAMES[axis]}.`,
    );
  if (channel.scale?.domain !== undefined)
    throw new OperationRefusedError(
      'This axis lists its categories in a fixed order, so sorting cannot change it.',
    );
  let sort: EncodingChannel['sort'] = null;
  if (by === 'manual') {
    const names = new Set(
      encodingRows(chart).flatMap((row) =>
        row[channel.field] == null ? [] : [String(row[channel.field])],
      ),
    );
    if (
      !order ||
      order.length !== names.size ||
      new Set(order).size !== names.size ||
      order.some((name) => !names.has(name))
    )
      throw new OperationInputError('“order” must name every category exactly once.');
    sort = [...order];
  } else if (by === 'name') sort = descending ? 'descending' : 'ascending';
  else if (by === 'value')
    sort = axis === 'x' ? (descending ? '-y' : 'y') : descending ? '-x' : 'x';
  return checkedEncoding(chart, { ...chart.encoding, [axis]: { ...channel, sort } });
}

/** Reads the item name for sorting history labels. @throws Never. */
export function sortNoun(chart: ChartSpec | null): 'bars' | 'columns' | 'categories' {
  if (!chart || markOf(chart) !== 'bar') return 'categories';
  return itemNoun(chart, true);
}
