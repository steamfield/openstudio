/** Fits a compact drawing above its fields while preserving the parts they edit. */
import type { Chrome } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../../../lib/studio-demo';

/** Caps either authored title form at the requested number of lines while preserving its text. */
export function compactTitle(title: Chrome['title'], maxLines = 2): Chrome['title'] {
  if (typeof title === 'string') return { text: title, style: { fontSize: 18, maxLines } };
  if (!title) return undefined;
  return { ...title, style: { ...title.style, fontSize: 18, maxLines } };
}

/** Clones the current drawing and spends its height on the title, axes and highlighted series. */
export function compactSpec(spec: SupportedSpec, height: number): SupportedSpec {
  const compact = structuredClone(spec);
  if ('type' in compact) return compact;
  compact.chrome = { title: compactTitle(compact.chrome?.title) };
  const color = compact.encoding.color;
  const highlight = color && 'field' in color ? color.highlight : undefined;
  compact.labels = highlight?.length ? { highlightedOnly: true } : false;
  compact.endpointLabels = highlight?.length ? { show: true, content: 'label' } : false;
  compact.legend = { ...compact.legend, show: false };
  compact.theme = {
    ...compact.theme,
    spacing: {
      ...compact.theme?.spacing,
      padding: height < 200 ? 0 : 8,
      chromeToChart: 0,
      chartToFooter: 0,
      axisMargin: 0,
      xAxisLabelPadding: 2,
    },
  };
  compact.chromeLayout = 'subtract';
  compact.watermark = false;
  compact.animation = false;
  return compact;
}

/**
 * Names the series in a legend above the plot, since end labels beside the lines take a third of
 * a phone's width. For the phone chart at rest; the shorter chart pinned over a keyboard keeps its
 * end labels, which need no rows of their own.
 */
export function legendForEndLabels(spec: SupportedSpec): SupportedSpec {
  if ('type' in spec) return spec;
  return {
    ...spec,
    legend: { ...spec.legend, show: true, position: 'top' },
    endpointLabels: false,
    labels: false,
  };
}
