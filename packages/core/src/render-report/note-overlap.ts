/** Reviews the text of visible callouts against the data in their own panel. */
import {
  type ChartLayout,
  computeLabelBounds,
  type DesignDiagnostic,
  detectCollision,
  type Mark,
  type Rect,
} from '@opendata-ai/openchart-core';

function coversMark(box: Rect, mark: Mark): boolean {
  if (mark.type === 'rect') return detectCollision(box, mark);
  if (mark.type === 'point') {
    const dx = Math.max(box.x - mark.cx, 0, mark.cx - box.x - box.width);
    const dy = Math.max(box.y - mark.cy, 0, mark.cy - box.y - box.height);
    return Math.hypot(dx, dy) < mark.r;
  }
  // A path's bounding box includes empty space. Check the observations along it.
  const points = mark.type === 'line' ? mark.points : mark.type === 'area' ? mark.topPoints : [];
  return points.some(
    ({ x, y }) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height,
  );
}

function covered(box: Rect, marks: Mark[]) {
  if (
    marks.some(
      (mark) =>
        'label' in mark &&
        mark.label?.visible &&
        detectCollision(box, mark.label.bounds ?? computeLabelBounds(mark.label)),
    )
  )
    return 'a data label';
  if (marks.some((mark) => coversMark(box, mark))) return 'a mark';
  return undefined;
}

/** Reports one warning per overlapping note, leaving its position and the drawing intact. */
export function noteOverlaps(layout: ChartLayout): DesignDiagnostic[] {
  const warnings = new Map<number, DesignDiagnostic>();
  const { width, height } = layout.dimensions;
  for (const panel of layout.facet?.panels ?? [layout]) {
    for (const [index, note] of panel.annotations.entries()) {
      if (note.type !== 'text' || !note.label?.visible || note.footnoteIndex !== undefined)
        continue;
      const box = note.label.bounds ?? note.bounds ?? computeLabelBounds(note.label);
      const part = covered(box, panel.marks);
      if (!part) continue;
      const position = note.specIndex ?? index;
      warnings.set(position, {
        code: 'note.overlap',
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        path: `/annotations/${position}`,
        viewport: { width, height },
        message: `The note “${note.label.text}” covers ${part}. Move the note or shorten it.`,
      });
    }
  }
  return [...warnings.values()];
}
