/** Fits refine above its fields with a single-line title beside the keyboard. */
import type { SupportedSpec } from '../../../lib/studio-demo';
import {
  compactSpec as compactChartSpec,
  compactTitle,
} from '../../shared/pinned-chart/compact-spec';

/** The shortest chart with room for a legend's rows above its plot. */
const LEGEND_MIN_HEIGHT = 240;

/**
 * Caps the chart title at one line, lays the axis title flat where its full text fits, and
 * names the series in a legend, since end labels beside the lines take a third of a phone's width.
 */
export function compactSpec(spec: SupportedSpec, height: number): SupportedSpec {
  const compact = compactChartSpec(spec, height);
  if ('type' in compact) return compact;
  compact.chrome = { ...compact.chrome, title: compactTitle(compact.chrome?.title, 1) };
  const y = compact.encoding.y;
  if (y && 'field' in y) y.axis = { ...y.axis, titleAngle: 0, titleAnchor: 'end' };
  if (height < LEGEND_MIN_HEIGHT) return compact;
  compact.legend = { ...compact.legend, show: true, position: 'top' };
  compact.endpointLabels = false;
  compact.labels = false;
  return compact;
}
