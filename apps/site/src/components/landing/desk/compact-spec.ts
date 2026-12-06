/** Fits the hero's live spec into the chart pinned above its inspector. */
import type { SupportedSpec } from '../../../lib/studio-demo';

/** Keeps the title and one legend row while leaving the compact plot room to draw. */
export function compactSpec(spec: SupportedSpec): SupportedSpec {
  const compact = structuredClone(spec);
  if ('type' in compact) return compact;
  const title = compact.chrome?.title;
  compact.chrome = {
    title:
      typeof title === 'string'
        ? { text: title, style: { fontSize: 18, maxLines: 2 } }
        : title
          ? { ...title, style: { ...title.style, fontSize: 18, maxLines: 2 } }
          : undefined,
  };
  compact.legend = { ...compact.legend, position: 'top', maxRows: 1, symbolLimit: 2 };
  compact.theme = {
    ...compact.theme,
    spacing: { ...compact.theme?.spacing, padding: 8, chromeToChart: 8, chartToFooter: 0 },
  };
  compact.endpointLabels = false;
  compact.chromeLayout = 'subtract';
  compact.watermark = false;
  compact.animation = false;
  return compact;
}
