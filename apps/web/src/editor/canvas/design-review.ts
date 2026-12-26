/** Reviews the rendered geometry against the authored document. */
import type { ChartLayout, DesignDiagnostic } from '@opendata-ai/openchart-core';
import { chartDiagnostics } from '@openstudio/core/render-report/chart-diagnostics';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';

/** The drawn layout consumed by the editor's geometry review. */
export type PreviewRenderer =
  { kind: 'chart'; instance: { layout: ChartLayout } } | { kind: 'table' | 'map' };

/** Reports chart diagnostics or the review scope for tables and maps. @throws {Error} When chart diagnosis fails. */
export function designReview(
  spec: SupportedSpec,
  renderer: PreviewRenderer,
  container: Pick<HTMLElement, 'clientWidth' | 'clientHeight'>,
): DesignDiagnostic[] {
  const chart = chartOf(spec);
  if (chart)
    return renderer.kind === 'chart' ? chartDiagnostics(chart, renderer.instance.layout) : [];
  if (!('type' in spec) || renderer.kind !== spec.type) return [];
  return [
    {
      code: 'review.scope',
      severity: 'info',
      status: 'uncheckable',
      origin: 'default',
      path: '/',
      viewport: {
        width: Math.round(container.clientWidth),
        height: Math.round(container.clientHeight),
      },
      message:
        'Geometry review currently covers Cartesian charts. Check this map or table at each preview size and with keyboard input.',
    },
  ];
}
