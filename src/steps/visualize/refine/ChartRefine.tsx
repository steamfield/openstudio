import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { ChartControls } from '../../../ChartControls';

/**
 * Lane c. Refine for charts: the sections in RFC 06 order, with the encoding
 * guard. Ports ChartControls.tsx:153-475 control by control.
 *
 * Contract:
 * - Sections, each a `Section`: "Horizontal axis" and "Vertical axis" (when the
 *   channel exists, {@link AxisSection}), "Colors", "Labels", then the mark
 *   section titled `markSectionTitle(chart)`, then "Sorting" only when an axis is
 *   nominal or ordinal.
 * - The guard: every `onEncoding` from a section goes through
 *   `checkedEncoding(chart, encoding)`. A throw shows its message as
 *   `role="alert"` at the top of the panel, and the Select keeps its old value.
 * - Section edits outside the encoding call `onChange` directly.
 *
 * Interim: the legacy `ChartControls annotations={false}` inside `data-legacy`.
 */

/** Props for {@link ChartRefine}. */
export interface ChartRefineProps {
  /** The chart being refined. */
  chart: ChartSpec;
  /** Commits the edited chart as one undoable change. */
  onChange(spec: ChartSpec): void;
}

/** The chart Refine body. */
export function ChartRefine({ chart, onChange }: ChartRefineProps): JSX.Element {
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        <ChartControls chart={chart} onChange={onChange} annotations={false} />
      </div>
    </div>
  );
}
