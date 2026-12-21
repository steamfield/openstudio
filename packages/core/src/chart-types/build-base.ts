/** Shared document settings and field channels for chart family builds. */

import type { ChartSpec, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { CompositionError, encodingFields, fieldChannel } from '../composition';
import { keyedOnRegions } from '../geography/predicates';
import { REGION_KEY_FIELD } from '../geography/types';
import { chartOf, type SupportedSpec, tableOf } from '../spec-kind';
import { markOf } from './shape';
import type { ChartTypeDef, ColumnAssignment, RoleId } from './types';

/** The data and document settings kept by every chart build, with compose's responsive defaults. */
export function chartBase(spec: SupportedSpec): Omit<ChartSpec, 'mark' | 'encoding'> {
  const chart = chartOf(spec);
  return {
    data: spec.data,
    fields: spec.fields,
    chrome: spec.chrome,
    theme: spec.theme,
    watermark: spec.watermark,
    animation: spec.animation,
    ...(chart?.transform ? { transform: chart.transform } : {}),
    responsive: { preserveEnd: true, labelSummary: true },
  };
}

/** The first assigned field for a role, or undefined when it is unassigned. */
export function roleField(assignment: ColumnAssignment, role: RoleId): string | undefined {
  return assignment[role]?.[0];
}

/**
 * Requires an assigned field that is available after the chart's transforms.
 * @throws {CompositionError} When the role is unassigned or its field is not in the data.
 * @throws {Error} When OpenChart cannot run the authored transforms.
 */
export function requireRole(
  def: Pick<ChartTypeDef, 'plural' | 'roles'>,
  spec: SupportedSpec,
  assignment: ColumnAssignment,
  role: RoleId,
): string {
  const field = roleField(assignment, role);
  if (!field) {
    const label = def.roles.find((candidate) => candidate.id === role)?.label ?? role;
    throw new CompositionError(`${def.plural} need ${label}.`);
  }
  if (!encodingFields(spec).includes(field))
    throw new CompositionError(`${field} is not in the data.`);
  return field;
}

/**
 * Encodes a role's field, preserving plotting settings independently of the row key.
 * @throws {Error} When OpenChart cannot run the authored transforms.
 */
export function roleChannel(spec: SupportedSpec, field: string): EncodingChannel {
  const { key: _rowKey, ...encoding } = chartOf(spec)?.encoding ?? {};
  const previous = Object.values(encoding).find(
    (channel): channel is EncodingChannel =>
      channel &&
      'field' in channel &&
      'type' in channel &&
      channel.type !== undefined &&
      channel.field === field,
  );
  return fieldChannel(spec, field, previous);
}

/**
 * Encodes a Group by field as a categorical series: one series per value, whatever its field type.
 * An ordinal channel stays ordinal; a date or number column becomes nominal, as `compose` did.
 * @throws {Error} When OpenChart cannot run the authored transforms.
 */
export function groupChannel(spec: SupportedSpec, field: string): EncodingChannel {
  const channel = roleChannel(spec, field);
  return channel.type === 'ordinal' ? channel : { ...channel, type: 'nominal' };
}

/** `Region id` when `spec` is a map keyed on it, the column the matcher writes. */
function regionKeyOf(spec: SupportedSpec): string | undefined {
  return keyedOnRegions(spec) ? REGION_KEY_FIELD : undefined;
}

/**
 * The chart's key field, table row key, a map's `Region id` key, or first identity field, in that
 * order.
 */
export function rowKeyOf(spec: SupportedSpec): string | undefined {
  return (
    chartOf(spec)?.encoding.key?.field ??
    tableOf(spec)?.rowKey ??
    regionKeyOf(spec) ??
    Object.keys(spec.fields ?? {}).find((field) => spec.fields?.[field]?.role === 'identity')
  );
}

function groupsByTransform(chart: ChartSpec | null): boolean {
  return !!chart?.transform?.some((step) => 'density' in step || 'aggregate' in step);
}

/** Bins, density samples and grouped observations do not identify one source row. */
export function groupsRows(spec: SupportedSpec): boolean {
  const chart = chartOf(spec);
  if (!chart) return false;
  const mark = markOf(chart);
  return (
    mark === 'histogram' ||
    mark === 'density' ||
    groupsByTransform(chart) ||
    !!(chart.encoding.x?.aggregate || chart.encoding.y?.aggregate)
  );
}

/** A row key for marks that still represent individual observations. */
export function keyEncoding(spec: SupportedSpec): Pick<Encoding, 'key'> {
  const field = groupsByTransform(chartOf(spec)) ? undefined : rowKeyOf(spec);
  return field ? { key: { field, type: 'nominal' } } : {};
}
