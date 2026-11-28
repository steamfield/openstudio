import type { VizSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../../Preview';

/**
 * Lane b. The fields block at the top of Chart type. Ports the role selects of
 * ChartControls.tsx:59-105.
 *
 * Contract:
 * - The roles draft is `useAuthoringDraft<CompositionRoles>('composition.roles',
 *   defaultRoles(spec))`, shared with {@link Gallery}; the old
 *   'composition.kind' draft is gone.
 * - Always four Selects, "Horizontal field", "Vertical field", "Series field
 *   (optional)" and "Interval endpoint", over `withNone(fieldOptions(...), 'None')`.
 * - Button "Apply composition" (secondary) calls
 *   `compose(spec, compositionOf(spec), roles)` then `onChange`. A throw shows
 *   `role="alert"` and leaves the chart unchanged. With no current composition
 *   (a map) it is disabled, with the help "Choose a chart type below".
 */

/** Props for {@link CompositionFields}. */
export interface CompositionFieldsProps {
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** Commits the re-composed visualization. */
  onChange(spec: VizSpec): void;
}

/** The composition's field roles and "Apply composition". */
export function CompositionFields({ spec, onChange }: CompositionFieldsProps): JSX.Element {
  void spec;
  void onChange;
  return <div data-stub="CompositionFields" />;
}
