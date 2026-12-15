/** Shared policy for columns whose values must stay in the browser. */
import { pointKeyOnlyLabels } from '../geography/predicates';
import { REGION_KEY_FIELD } from '../geography/types';
import type { OperationCall } from '../operations/types';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { authoredDomainOf } from '../refine/readers';
import { chartOf, mapOf } from '../spec-kind';

function rowIdentities(project: StudioProject): Set<string> {
  const names = new Set<string>();
  for (const [name, field] of [
    ...Object.entries(project.sourceFields ?? {}),
    ...Object.entries(project.spec.fields ?? {}),
  ])
    if (field.role === 'identity') names.add(name);
  const spec = project.spec;
  const key = 'type' in spec && spec.type === 'table' ? spec.rowKey : spec.encoding.key?.field;
  if (key !== undefined) names.add(key);
  if (project.sourceKey !== undefined) names.add(project.sourceKey);
  // A map's matched region ids are derived keys, never data the assistant reads or writes.
  if (mapOf(spec)) names.add(REGION_KEY_FIELD);
  return names;
}

/**
 * Identity columns of the chart rows and of a map's point rows, which add the point key unless it
 * only labels the symbols (a city name is data, not a row id).
 */
export function identityColumns(project: StudioProject): {
  rows: Set<string>;
  points: Set<string>;
} {
  const rows = rowIdentities(project);
  const points = new Set(rows);
  const map = mapOf(project.spec);
  const pointKey = map?.points?.key?.field;
  if (map && pointKey !== undefined && !pointKeyOnlyLabels(map)) points.add(pointKey);
  return { rows, points };
}

/** Identity and hidden columns for each table: values that never leave the browser. */
export function withheldColumns(project: StudioProject): {
  rows: Set<string>;
  points: Set<string>;
} {
  const { rows, points } = identityColumns(project);
  for (const [name, column] of Object.entries(project.columns ?? {}))
    if (column.hidden) {
      rows.add(name);
      points.add(name);
    }
  return { rows, points };
}

function suppliesYLimits(step: unknown): boolean {
  if (!isPlainObject(step) || !isPlainObject(step.spec)) return false;
  const { encoding } = step.spec;
  if (!isPlainObject(encoding) || !isPlainObject(encoding.y)) return false;
  const { scale } = encoding.y;
  return isPlainObject(scale) && Array.isArray(scale.domain);
}

/**
 * Even without notes, a narrow date range tests whether a line crosses a guessed Y bound.
 * Check inherited limits too, since a prior axis edit can change the base. Timing edits
 * on automatic axes can keep existing point predicates and step limits unchanged.
 */
export function sequenceRowsRefusal(
  call: OperationCall,
  project: StudioProject,
): string | undefined {
  if (call.name !== 'sequence.set' && call.name !== 'sequence.edit') return;
  if (!isPlainObject(call.input)) return;
  const supplied = call.name === 'sequence.set' ? call.input.sequence : call.input;
  if (!isPlainObject(supplied)) return;
  const encoding = chartOf(project.spec)?.encoding;
  if (
    authoredDomainOf(encoding?.y) ||
    (call.name === 'sequence.edit'
      ? suppliesYLimits(supplied)
      : suppliesYLimits(supplied.intro) ||
        (Array.isArray(supplied.steps) && supplied.steps.some(suppliesYLimits)))
  )
    return 'Rows are not sent for this chart. Use an automatic Y axis and omit step limits or use the filtered domain.';
  if (!Array.isArray(supplied.annotations)) return;
  const color = encoding?.color;
  const series = color && 'field' in color ? color.field : undefined;
  const restricted = (point: unknown): boolean => {
    if (!isPlainObject(point)) return false;
    if (Array.isArray(point.and)) return point.and.some(restricted);
    const field = point.field;
    return (
      typeof field === 'string' &&
      (field === encoding?.y?.field || (field !== encoding?.x?.field && field !== series))
    );
  };
  if (supplied.annotations.some((note) => isPlainObject(note) && restricted(note.point)))
    return 'Rows are not sent for this chart. Identify a point by its date and series only.';
}
