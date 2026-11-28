/**
 * Stable ids for chart annotations: every annotation, in the base chart and in
 * each breakpoint override, gets an id so references survive reordering.
 */

import type { Annotation, Breakpoint } from '@opendata-ai/openchart-core';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { isPlainObjectList } from './fields';

const BREAKPOINTS: readonly Breakpoint[] = ['compact', 'medium', 'full'];

/**
 * Read the base and breakpoint annotation lists, checking their shape.
 * @throws {Error} When the saved annotations or their ids are malformed.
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
      throw new Error('The chart annotations are invalid.');
  }
  return lists;
}

function addListIds(annotations: Annotation[], usedIds: Set<string | undefined>): Annotation[] {
  let nextNumber = 1;
  return annotations.map((annotation, index) => {
    if (annotation.id !== undefined) return annotation;
    nextNumber = Math.max(nextNumber, index + 1);
    while (usedIds.has(`annotation-${nextNumber}`)) nextNumber += 1;
    const id = `annotation-${nextNumber}`;
    usedIds.add(id);
    nextNumber += 1;
    return { ...annotation, id };
  });
}

/**
 * Add stable ids to chart annotations whose saved ids are absent.
 * @throws {Error} When the saved annotations or their ids are malformed.
 */
export function withAnnotationIds(spec: SupportedSpec): SupportedSpec {
  const chart = chartOf(spec);
  if (!chart) return spec;

  const lists = readAnnotationLists(chart);
  if (!lists.some((annotations) => annotations.some(({ id }) => id === undefined))) return chart;
  const usedIds = new Set(lists.flatMap((annotations) => annotations.map(({ id }) => id)));
  const upgraded = { ...chart };
  if (chart.annotations) upgraded.annotations = addListIds(chart.annotations, usedIds);
  if (chart.overrides) {
    const overrides = { ...chart.overrides };
    for (const breakpoint of BREAKPOINTS) {
      const override = overrides[breakpoint];
      if (override?.annotations)
        overrides[breakpoint] = {
          ...override,
          annotations: addListIds(override.annotations, usedIds),
        };
    }
    upgraded.overrides = overrides;
  }
  return upgraded;
}
