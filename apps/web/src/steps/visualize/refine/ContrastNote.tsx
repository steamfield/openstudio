/** Contrast feedback for an authored chart color against its paper. */
import { contrastRatio, isOpaqueColor } from '@opendata-ai/openchart-core';

/** Reports contrast below 3:1 when both colors are opaque. */
export function ContrastNote({ color, background }: { color: string; background: string }) {
  if (!isOpaqueColor(color) || !isOpaqueColor(background)) return null;
  const ratio = contrastRatio(color, background);
  if (ratio >= 3) return null;
  return (
    <p className="type-caption text-muted">
      <span className="text-warning">Low contrast</span>, {ratio.toFixed(1)}:1 on the background.
    </p>
  );
}
