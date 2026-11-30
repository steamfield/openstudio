/**
 * Stable ids for chart annotations: every annotation, in the base chart and in
 * each breakpoint override, gets an id so references survive reordering.
 */

import type { Annotation, Breakpoint, ChartSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { isPlainObjectList } from './fields';

const BREAKPOINTS: readonly Breakpoint[] = ['compact', 'medium', 'full'];

/**
 * Read the base and breakpoint annotation lists, checking their shape.
 * @throws {ProjectFormatError} When the saved annotations or their ids are malformed.
 */
export function readAnnotationLists(spec: SupportedSpec): Annotation[][] {
  const chart = chartOf(spec);
  if (!chart) return [];
  const lists = [
    chart.annotations,
    ...BREAKPOINTS.map((breakpoint) => chart.overrides?.[breakpoint]?.annotations),
  ].filter((annotations) => annotations !== undefined);
  for (const annotations of lists) {
    if (
      !isPlainObjectList(annotations) ||
      annotations.some(({ id }) => id !== undefined && typeof id !== 'string')
    )
      throw new ProjectFormatError('The chart annotations are invalid.');
  }
  return lists;
}

/** Whether each note in the list can keep its id: present, not empty, and not repeated in that list. */
function keepsIdIn(annotations: Annotation[]): (note: Annotation) => boolean {
  const counts = new Map<string, number>();
  for (const { id } of annotations) {
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return ({ id }) => Boolean(id && counts.get(id) === 1);
}

/**
 * Numbers each note that cannot keep its id `annotation-<n>`: n is its 1-based
 * position, or the next number above it no id in `used` holds.
 */
function repairList(annotations: Annotation[], used: Set<string>): Annotation[] {
  const keepsId = keepsIdIn(annotations);
  if (annotations.every(keepsId)) return annotations;
  let nextNumber = 1;
  return annotations.map((note, index) => {
    if (keepsId(note)) return note;
    nextNumber = Math.max(nextNumber, index + 1);
    while (used.has(`annotation-${nextNumber}`)) nextNumber += 1;
    const id = `annotation-${nextNumber}`;
    used.add(id);
    nextNumber += 1;
    return { ...note, id };
  });
}

/**
 * Give every note with a missing, empty or repeated id a new `annotation-<n>`
 * id, in the base list and in each breakpoint override. A breakpoint list
 * replaces the base list at that width, so an id is repeated only within one
 * list. New ids avoid every id already saved, including repeated ones, so an
 * old ambiguous reference cannot name a repaired note, and avoid `reservedId`,
 * which belongs to a note about to be added. Returns `spec` itself when every
 * note keeps its id.
 * @throws {ProjectFormatError} When the saved annotations or their ids are malformed.
 */
export function withAnnotationIds(spec: ChartSpec, reservedId?: string): ChartSpec;
/** Repair note ids on a supported visualization; tables and maps come back unchanged. */
export function withAnnotationIds(spec: SupportedSpec, reservedId?: string): SupportedSpec;
export function withAnnotationIds(spec: SupportedSpec, reservedId?: string): SupportedSpec {
  const chart = chartOf(spec);
  if (!chart) return spec;
  const lists = readAnnotationLists(chart);
  if (lists.every((annotations) => annotations.every(keepsIdIn(annotations)))) return chart;

  const used = new Set(lists.flatMap((annotations) => annotations.flatMap(({ id }) => id ?? [])));
  if (reservedId !== undefined) used.add(reservedId);
  const repaired = { ...chart };
  if (chart.annotations) repaired.annotations = repairList(chart.annotations, used);
  if (chart.overrides) {
    const overrides = { ...chart.overrides };
    for (const breakpoint of BREAKPOINTS) {
      const override = overrides[breakpoint];
      if (override?.annotations)
        overrides[breakpoint] = {
          ...override,
          annotations: repairList(override.annotations, used),
        };
    }
    repaired.overrides = overrides;
  }
  return repaired;
}
