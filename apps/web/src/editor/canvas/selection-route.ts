/** Routes a selected chart element to its inspector. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import { type ChartRef, refFromElement } from '@openstudio/core/chart-ref';
import { deriveChartType } from '@openstudio/core/chart-type';
import { seriesField } from '@openstudio/core/chart-types/shape';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import type { EditorRoute, VisualizeTab } from '../../app/routes';

/** A stable selected part and its optional inspector destination. @throws Never. */
export interface PartRoute {
  part: ChartRef;
  tab?: VisualizeTab;
  field?: string;
}

/** The inspector edits only the base list. An override may reuse any of its ids. */
export function inspectorPart(element: ElementRef, spec: SupportedSpec): ChartRef | null {
  if (element.type === 'annotation' && element.path?.startsWith('/overrides/')) return null;
  if (element.type === 'series' && element.series === null) {
    const chart = chartOf(spec);
    if (chart && deriveChartType(chart) === 'line' && !seriesField(chart) && chart.encoding.y)
      return { kind: 'series', name: chart.encoding.y.field };
  }
  return refFromElement(element, spec);
}

/** Opens the inspector that owns a part; pointer selections may also request its named input. @throws Never. */
export function routeSelection(
  element: ElementRef,
  spec: SupportedSpec,
  route: EditorRoute,
  pointer = false,
  placing = false,
): PartRoute | null {
  if (route.name !== 'visualize') return null;
  const part = inspectorPart(element, spec);
  if (!part || !['axis', 'series', 'legend', 'annotation', 'chrome'].includes(part.kind))
    return null;
  if (route.tab === 'annotate' && placing && part.kind === 'axis') return { part };
  const tab = part.kind === 'annotation' || part.kind === 'chrome' ? 'annotate' : 'refine';
  let field: string | undefined;
  if (pointer) {
    if (part.kind === 'chrome')
      field = {
        title: 'Title',
        subtitle: 'Description',
        footer: 'Notes',
        source: 'Source name',
        byline: 'Byline',
      }[part.key];
    if (part.kind === 'annotation') {
      const note =
        'annotations' in spec ? spec.annotations?.find(({ id }) => id === part.id) : null;
      field = note?.type === 'text' ? 'Text' : 'Label';
    }
    if (part.kind === 'axis') field = `${part.axis.toUpperCase()} axis title`;
    if (part.kind === 'series')
      field =
        element.type === 'series' && element.series === null
          ? 'Chart color'
          : part.name
            ? `${part.name} color`
            : 'Blank series color';
    if (part.kind === 'legend') field = 'Legend position';
  }
  return { part, ...(route.tab === tab ? {} : { tab }), ...(field ? { field } : {}) };
}
