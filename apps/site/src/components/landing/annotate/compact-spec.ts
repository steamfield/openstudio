/** Fits the annotate drawing above its fields while preserving the parts they edit. */
import type { Chrome } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../../../lib/studio-demo';

/** Caps either authored title form at two lines while preserving its text. */
function compactTitle(title: Chrome['title']): Chrome['title'] {
  if (typeof title === 'string') return { text: title, style: { fontSize: 18, maxLines: 2 } };
  if (!title) return undefined;
  return { ...title, style: { ...title.style, fontSize: 18, maxLines: 2 } };
}

/** Clones the current drawing and spends its height on the title, axes and highlighted series. */
export function compactSpec(
  spec: SupportedSpec,
  height: number,
  noteId: string | null,
  draft: string | null,
): SupportedSpec {
  const compact = structuredClone(spec);
  if ('type' in compact) return compact;
  if (draft !== null) {
    compact.annotations = compact.annotations?.map((note) =>
      note.type === 'text' && note.id === noteId ? { ...note, text: draft } : note,
    );
  }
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
