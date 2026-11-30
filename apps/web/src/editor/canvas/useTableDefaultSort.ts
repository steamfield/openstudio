/**
 * Keeps a table preview's sort state in step with the spec's default sort. A reader's header sort
 * lives in the renderer and would otherwise hide a default sort the author just changed, so each
 * update that changes the default also resets the renderer's sort to it.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableInstance, TableUpdateOptions } from '@opendata-ai/openchart-vanilla';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { useMemo, useRef } from 'react';

/** What {@link useTableDefaultSort} gives the Preview. */
export interface TableDefaultSort {
  /** Records the default sort of a spec the renderer was just mounted with. */
  mounted(spec: SupportedSpec): void;
  /** Updates `table` to `spec`, and resets its sort state when the default sort changed. */
  update(table: TableInstance, spec: TableSpec, options: TableUpdateOptions): void;
}

/**
 * The default-sort reset for a table preview whose first spec is `initial`. The returned object is
 * stable across renders.
 */
export function useTableDefaultSort(initial: SupportedSpec): TableDefaultSort {
  const applied = useRef(tableOf(initial)?.sort);
  return useMemo(
    () => ({
      mounted(spec) {
        applied.current = tableOf(spec)?.sort;
      },
      update(table, spec, options) {
        table.update(spec, options);
        const previous = applied.current;
        if (spec.sort?.column !== previous?.column || spec.sort?.direction !== previous?.direction)
          table.setState({ sort: spec.sort ?? null });
        applied.current = spec.sort;
      },
    }),
    [],
  );
}
