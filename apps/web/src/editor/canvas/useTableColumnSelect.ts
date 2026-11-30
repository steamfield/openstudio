/**
 * A table preview's select mode: the mount options that turn header labels into buttons and
 * forward their presses, the update options that draw the selection with each new spec, and an
 * effect that draws a selection made elsewhere (the Refine list) on the table already drawn.
 * The table is never remounted to change its selection.
 */

import type { ElementRef } from '@opendata-ai/openchart-core';
import type { TableMountOptions, TableUpdateOptions } from '@opendata-ai/openchart-vanilla';
import { messageOf } from '@openstudio/core/errors';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import type { TableColumnSelection } from '../state/state';
import type { PreviewRenderer } from './mountRenderer';

/** What {@link useTableColumnSelect} reads from the Preview. */
export interface TableColumnSelectInput {
  /** The mounted renderer; only a table is updated. */
  instance: RefObject<PreviewRenderer | null>;
  /** The spec the renderer last drew. */
  drawnSpec: RefObject<SupportedSpec | null>;
  /** The spec this render asks for; when it differs from `drawnSpec`, the Preview's spec update draws the selection. */
  spec: SupportedSpec;
  /** Whether the preview is a table in select mode. */
  enabled: boolean;
  selected: TableColumnSelection | null;
  /** Receives the column a header press selects, or null when the reader clears it with Escape. */
  onSelect: ((selection: TableColumnSelection | null) => void) | undefined;
  /** Receives the engine's message when drawing a selection fails. */
  onFailure: (message: string) => void;
}

/** The options a table preview passes to OpenChart in select mode. */
export interface TableColumnSelect {
  /** Options for `createTable`; empty when select mode is off. */
  mountOptions(): Partial<TableMountOptions>;
  /** Options for `update` with a new spec, carrying the current selection; empty when select mode is off. */
  updateOptions(): TableUpdateOptions;
}

/** OpenChart's reference to the column `selection` names; null when none is selected. */
function columnElement(selection: TableColumnSelection | null): ElementRef | null {
  return selection ? { type: 'column', key: selection.field, index: selection.index } : null;
}

/** A selection's identity, compared to skip drawing a selection the table already shows. */
function selectionKey(selection: TableColumnSelection | null): string | null {
  return selection ? `${selection.index}:${selection.field}` : null;
}

/** Select mode for a table preview; see the module comment. */
export function useTableColumnSelect(input: TableColumnSelectInput): TableColumnSelect {
  const { instance, drawnSpec, enabled, onFailure } = input;
  const latest = useRef(input);
  latest.current = input;
  // The selection the table draws now, whether set at mount, by a header press or by an update.
  const drawn = useRef<string | null>(null);
  const key = enabled ? selectionKey(input.selected) : null;

  useEffect(() => {
    const table = tableOf(drawnSpec.current ?? latest.current.spec);
    // A new spec is drawn with its selection by the Preview's update, through `updateOptions`.
    const specChanged = drawnSpec.current !== latest.current.spec;
    const renderer = instance.current;
    if (!enabled || renderer?.kind !== 'table' || !table || specChanged || drawn.current === key)
      return;
    try {
      const selectedElement = columnElement(latest.current.selected);
      renderer.instance.update(structuredClone(table), { selectedElement });
      drawn.current = key;
    } catch (reason) {
      onFailure(messageOf(reason));
    }
  }, [enabled, key, instance, drawnSpec, onFailure]);

  // Stable while `enabled` holds, so the Preview's effects can depend on it.
  return useMemo(() => {
    const forward = (selection: TableColumnSelection | null): void => {
      drawn.current = selectionKey(selection);
      latest.current.onSelect?.(selection);
    };
    return {
      mountOptions() {
        if (!enabled) return {};
        drawn.current = selectionKey(latest.current.selected);
        return {
          interaction: 'select',
          selectedElement: columnElement(latest.current.selected),
          onSelect: (element) => {
            if (element.type === 'column') forward({ field: element.key, index: element.index });
          },
          onDeselect: () => forward(null),
        };
      },
      updateOptions() {
        if (!enabled) return {};
        drawn.current = selectionKey(latest.current.selected);
        return { selectedElement: columnElement(latest.current.selected) };
      },
    };
  }, [enabled]);
}
