/** Contrast feedback for an authored chart color against its paper. */
import { contrastRatio } from '@opendata-ai/openchart-core';

/** Reports colors below the chart's 3:1 contrast threshold. @throws Error When a supplied color cannot be parsed. */
export function ContrastNote({ color, background }: { color: string; background: string }) {
  const ratio = contrastRatio(color, background);
  if (ratio >= 3) return null;
  return (
    <p className="type-caption text-muted">
      <span className="text-warning">Low contrast</span>, {ratio.toFixed(1)}:1 on the background.
    </p>
  );
}
