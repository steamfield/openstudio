/** Fits refine above its fields with a single-line title beside the keyboard. */
import type { SupportedSpec } from '../../../lib/studio-demo';
import {
  compactSpec as compactChartSpec,
  compactTitle,
} from '../../shared/pinned-chart/compact-spec';

/** Caps the chart title at one line while retaining the axis title. */
export function compactSpec(spec: SupportedSpec, height: number): SupportedSpec {
  const compact = compactChartSpec(spec, height);
  if ('type' in compact) return compact;
  compact.chrome = { ...compact.chrome, title: compactTitle(compact.chrome?.title, 1) };
  return compact;
}
