/** Routes a selected chart element to its inspector. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import type { EditorRoute, VisualizeTab } from '../../app/routes';
import { type ChartRef, refFromElement } from '../../core/chart-ref';
import type { SupportedSpec } from '../../core/spec-kind';

/** A stable selected part and its optional inspector destination. @throws Never. */
export interface PartRoute {
  part: ChartRef;
  tab?: VisualizeTab;
}

/** Selects annotations only while Annotate is open. @throws Never. */
export function routeSelection(
  element: ElementRef,
  spec: SupportedSpec,
  route: EditorRoute,
): PartRoute | null {
  if (route.name !== 'visualize' || route.tab !== 'annotate') return null;
  const part = refFromElement(element, spec);
  return part?.kind === 'annotation' ? { part } : null;
}
