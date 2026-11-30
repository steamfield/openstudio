/** Column profiling and assignment contracts for the gallery. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { encodingRows, visibleFields } from '../composition';
import { type FieldType, fieldType } from '../document';
import type { RecipeStep } from '../recipe/types';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { rowKeyOf } from './build-base';
import { columnsFold } from './columns-fold';
import { deriveType } from './derive';
import { chartTypeDef } from './registry';
import { seriesField } from './shape';
import type { ChartTypeDef, ColumnAssignment, ColumnProfile, RoleDef, RoleId } from './types';

const ROLE_LABELS: Record<RoleId, string> = {
  labels: 'Labels',
  values: 'Values',
  end: 'End',
  groupBy: 'Group by',
  x: 'X',
  y: 'Y',
  size: 'Size',
};
const TYPE_NAMES: Record<FieldType, string> = { number: 'numeric', text: 'text', date: 'date' };

/**
 * Profiles visible columns after authored transforms, in data order.
 * @throws {Error} When OpenChart cannot run the authored transforms.
 */
export function profileColumns(spec: SupportedSpec): ColumnProfile {
  const rows = encodingRows(spec);
  const rowKey = rowKeyOf(spec);
  const columns = visibleFields({ ...spec, data: rows })
    .filter((field) => field !== rowKey)
    .map((field) => ({ field, type: fieldType(rows, field, spec.fields) }));
  return {
    columns,
    numbers: columns.filter((column) => column.type === 'number').length,
    texts: columns.filter((column) => column.type === 'text').length,
    dates: columns.filter((column) => column.type === 'date').length,
  };
}

function keptAssignment(
  def: ChartTypeDef,
  profile: ColumnProfile,
  keep: ColumnAssignment,
): ColumnAssignment {
  const assignment: ColumnAssignment = {};
  const assigned = new Set<string>();
  for (const role of def.roles) {
    const columns = keep[role.id];
    if (!columns?.length || new Set(columns).size !== columns.length) continue;
    const compatible = columns.every((field) => {
      const column = profile.columns.find((column) => column.field === field);
      return column && role.accepts.includes(column.type) && !assigned.has(field);
    });
    if (!compatible) continue;
    const selected = role.stacks ? columns : columns.slice(0, role.max);
    assignment[role.id] = [...selected];
    for (const field of selected) assigned.add(field);
  }
  return assignment;
}

function firstUnassigned(role: RoleDef, profile: ColumnProfile, assigned: Set<string>) {
  for (const type of role.accepts) {
    const column = profile.columns.find(
      (column) => column.type === type && !assigned.has(column.field),
    );
    if (column) return column.field;
  }
  return undefined;
}

function repeatGroup(
  labels: string | undefined,
  profile: ColumnProfile,
  rows: readonly DataRow[],
  assigned: Set<string>,
): string | undefined {
  if (labels === undefined) return undefined;
  const labelValues = rows.map((row) => String(row[labels]));
  if (new Set(labelValues).size === rows.length) return undefined;
  const group = profile.columns.find(
    (column) => column.type === 'text' && !assigned.has(column.field),
  );
  if (!group) return undefined;
  const pairs = rows.map((row) => JSON.stringify([String(row[labels]), String(row[group.field])]));
  return new Set(pairs).size === rows.length ? group.field : undefined;
}

/**
 * Keeps compatible assignments, fills required roles in preference order, and uses
 * optional Group by only when it makes repeated Labels unique.
 * @throws Never.
 */
export function autoAssign(
  def: ChartTypeDef,
  profile: ColumnProfile,
  rows: readonly DataRow[],
  keep: ColumnAssignment = {},
): ColumnAssignment {
  const assignment = keptAssignment(def, profile, keep);
  const assigned = new Set(Object.values(assignment).flat());
  for (const role of def.roles) {
    if (role.id === 'groupBy' && (assignment.values?.length ?? 0) > 1) continue;
    if (assignment[role.id]?.length || role.min < 1) continue;
    const field = firstUnassigned(role, profile, assigned);
    if (field === undefined) continue;
    assignment[role.id] = [field];
    assigned.add(field);
  }
  if (
    (assignment.values?.length ?? 0) <= 1 &&
    def.roles.some((role) => role.id === 'groupBy' && role.min === 0) &&
    !assignment.groupBy
  ) {
    const field = repeatGroup(assignment.labels?.[0], profile, rows, assigned);
    if (field !== undefined) assignment.groupBy = [field];
  }
  return assignment;
}

/**
 * Reads roles through the derived type's channels, or returns an empty assignment for table, map and custom.
 * A matching Columns stack or final fold is read as its original Values columns with no Group by
 * when its key and value match the chart's Group by and Values fields.
 * @throws Never.
 */
export function readAssignment(
  spec: SupportedSpec,
  recipe: readonly RecipeStep[] = [],
): ColumnAssignment {
  const def = chartTypeDef(deriveType(spec));
  const chart = chartOf(spec);
  const assignment: ColumnAssignment = {};
  if (!def || !chart) return assignment;
  for (const role of def.roles) {
    const channelName = def.channels[role.id];
    if (!channelName) continue;
    const channel = chart.encoding[channelName];
    const field =
      role.id === 'groupBy' && channelName === 'color'
        ? seriesField(chart)
        : channel && 'field' in channel
          ? channel.field
          : undefined;
    if (field !== undefined) assignment[role.id] = [field];
  }
  const group =
    assignment.groupBy?.[0] ??
    (def.group === 'Parts of a whole' ? chart.encoding.facet?.field : undefined);
  const stack = recipe.find(
    (step) =>
      step.kind === 'stack' &&
      step.owner === 'columns' &&
      step.key === group &&
      step.value === assignment.values?.[0],
  );
  const columns = stack?.kind === 'stack' ? stack.columns : columnsFold(spec)?.fold;
  if (columns) {
    assignment.values = [...columns];
    delete assignment.groupBy;
  }
  return assignment;
}

/**
 * Gives the refusal sentence for a role change, or undefined when it is allowed.
 * @throws Never.
 */
export function checkAssignment(
  def: ChartTypeDef,
  current: ColumnAssignment,
  role: RoleId,
  columns: readonly string[],
  profile: ColumnProfile,
): string | undefined {
  const target = def.roles.find((candidate) => candidate.id === role);
  if (!target) return `${def.plural} have no ${ROLE_LABELS[role]}.`;
  const unknown = columns.find(
    (field) => !profile.columns.some((column) => column.field === field),
  );
  if (unknown !== undefined) return `${unknown} is not in the data.`;
  for (const field of columns) {
    const other = def.roles.find(
      (candidate) => candidate.id !== role && current[candidate.id]?.includes(field),
    );
    if (other) return `${field} is already in ${other.label}.`;
  }
  for (const field of columns) {
    const column = profile.columns.find((column) => column.field === field);
    if (column && !target.accepts.includes(column.type))
      return `${target.label} takes ${target.accepts.map((type) => TYPE_NAMES[type]).join(' or ')} columns. ${field} is ${column.type}.`;
  }
  if (columns.length > target.max && !target.stacks) {
    const label = target.label === 'Values' ? target.label : target.label.toLowerCase();
    return `${def.plural} take one ${label} column.`;
  }
  if (
    (role === 'values' && target.stacks && columns.length > 1 && current.groupBy?.length) ||
    (role === 'groupBy' && columns.length && (current.values?.length ?? 0) > 1)
  )
    return 'Use several Values or a Group by column, not both.';
  if (!columns.length && target.min >= 1) return `${def.plural} need ${target.label}.`;
  return undefined;
}
