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

/** Keeps Annotate in place and opens the inspector for parts selected on other Visualize tabs. @throws Never. */
export function routeSelection(
  element: ElementRef,
  spec: SupportedSpec,
  route: EditorRoute,
): PartRoute | null {
  if (route.name !== 'visualize') return null;
  const part = refFromElement(element, spec);
  if (!part || !['axis', 'series', 'legend', 'annotation'].includes(part.kind)) return null;
  if (route.tab === 'annotate') return { part };
  return { part, tab: part.kind === 'annotation' ? 'annotate' : 'refine' };
}
