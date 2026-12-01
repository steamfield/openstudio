/** Adapts editor column selections to OpenChart element references. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import { useMemo } from 'react';
import type { TableColumnSelection } from '../state/state';

/** Connects table column presses to the editor selection and clears obsolete selections. */
export function useTableColumnSelect(enabled: boolean, selected: TableColumnSelection | null) {
  const field = selected?.field;
  const index = selected?.index;
  return useMemo<ElementRef | null>(
    () =>
      enabled && field !== undefined && index !== undefined
        ? { type: 'column', key: field, index }
        : null,
    [enabled, field, index],
  );
}
