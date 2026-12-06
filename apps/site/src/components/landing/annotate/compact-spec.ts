/** Previews the note draft in annotate's compact drawing. */
import type { SupportedSpec } from '../../../lib/studio-demo';
import { compactSpec as compactChartSpec } from '../../shared/pinned-chart/compact-spec';

/** Maps the current draft onto a clone before fitting the drawing above its fields. */
export function compactSpec(
  spec: SupportedSpec,
  height: number,
  noteId: string | null,
  draft: string | null,
): SupportedSpec {
  const preview = structuredClone(spec);
  if (!('type' in preview) && draft !== null) {
    preview.annotations = preview.annotations?.map((note) =>
      note.type === 'text' && note.id === noteId ? { ...note, text: draft } : note,
    );
  }
  return compactChartSpec(preview, height);
}
