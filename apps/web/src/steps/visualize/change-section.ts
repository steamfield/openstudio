/** Finds the inspector destination of a successful assistant operation. */

import type { RefineSection } from '@openstudio/core/chart-types/types';
import type { OperationName } from '@openstudio/core/operations/types';
import { refineOf } from '@openstudio/core/refine/controls';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import type { VisualizeTab } from '../../app/routes';

/** Uses the chart's control declarations for Refine, with tab fallbacks for other operation areas. */
export function changeSection(
  operation: OperationName,
  spec: SupportedSpec,
): { tab: VisualizeTab; section?: RefineSection } {
  const chart = chartOf(spec);
  const control = chart && refineOf(chart).find(({ operations }) => operations.includes(operation));
  if (control) return { tab: 'refine', section: control.section };
  // The other tabs have no operation declarations. Their operation namespaces name the tab.
  const area = operation.split('.')[0];
  if (['text', 'annotation', 'referenceLine', 'range', 'endLabel', 'tooltip'].includes(area))
    return { tab: 'annotate' };
  if (['layout', 'theme'].includes(area)) return { tab: 'layout' };
  if (['chartType', 'columns'].includes(area)) return { tab: 'chart-type' };
  return { tab: 'refine' };
}
