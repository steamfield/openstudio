/** Reviews the rendered geometry against the authored document. */
import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import { diagnoseChart } from '@opendata-ai/openchart-engine';
import type { ChartInstance, GeoMapInstance, TableInstance } from '@opendata-ai/openchart-vanilla';
import type { SupportedSpec } from '../../core/spec-kind';

/** Reports chart diagnostics or the review scope for tables and maps. @throws {Error} When chart diagnosis fails. */
export function designReview(
  spec: SupportedSpec,
  instance: ChartInstance | TableInstance | GeoMapInstance,
  container: HTMLElement,
): DesignDiagnostic[] {
  if (!('type' in spec)) return diagnoseChart(spec, (instance as ChartInstance).layout);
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
