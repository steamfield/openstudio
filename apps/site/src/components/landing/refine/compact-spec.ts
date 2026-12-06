/** Fits refine above its fields with a single-line title beside the keyboard. */
import type { SupportedSpec } from '../../../lib/studio-demo';
import {
  compactSpec as compactChartSpec,
  compactTitle,
} from '../../shared/pinned-chart/compact-spec';

/**
 * Caps the chart title at one line, lays the axis title flat where its full text fits.
 */
export function compactSpec(spec: SupportedSpec, height: number): SupportedSpec {
  const compact = compactChartSpec(spec, height);
  if ('type' in compact) return compact;
  compact.chrome = { ...compact.chrome, title: compactTitle(compact.chrome?.title, 1) };
  const y = compact.encoding.y;
  if (y && 'field' in y) y.axis = { ...y.axis, titleAngle: 0, titleAnchor: 'end' };
  return compact;
}
