/** Fits the hero's live spec into the chart pinned above its inspector. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../../../lib/studio-demo';
import { compactTitle } from '../../shared/pinned-chart/compact-spec';

/** Keeps value labels on highlighted series without introducing a color highlight. */
function compactLabels(spec: ChartSpec): ChartSpec['labels'] {
  const color = spec.encoding.color;
  const highlight = color && 'field' in color ? color.highlight : undefined;
  if (!highlight?.length) return false;
  return { ...(typeof spec.labels === 'object' ? spec.labels : {}), highlightedOnly: true };
}

/** Keeps the title readable, trading axes and the legend for plot room beside the keyboard. */
export function compactSpec(spec: SupportedSpec, height = 256): SupportedSpec {
  const compact = structuredClone(spec);
  if ('type' in compact) return compact;
  compact.chrome = { title: compactTitle(compact.chrome?.title) };
  compact.labels = compactLabels(compact);
  const cramped = height < 200;
  compact.legend = {
    ...compact.legend,
    show: !cramped,
    position: 'top',
    maxRows: 1,
    symbolLimit: 2,
  };
  compact.theme = {
    ...compact.theme,
    spacing: {
      ...compact.theme?.spacing,
      padding: cramped ? 0 : 8,
      chromeToChart: cramped ? 0 : 8,
      chartToFooter: 0,
      ...(cramped ? { xAxisHeight: 16, axisMargin: 0, xAxisLabelPadding: 2 } : {}),
    },
  };
  if (cramped) {
    compact.encoding = {
      ...compact.encoding,
      x: compact.encoding.x ? { ...compact.encoding.x, axis: false } : undefined,
      y: compact.encoding.y ? { ...compact.encoding.y, axis: false } : undefined,
    };
  }
  compact.endpointLabels = cramped ? { show: true, content: 'label' } : false;
  compact.chromeLayout = 'subtract';
  compact.watermark = false;
  compact.animation = false;
  return compact;
}
