/**
 * The bounded read of a chart's size-specific layout choices that the assistant and the MCP
 * `read_chart` tool show: which sizes this chart adjusts, their saved definitions, the adjusted
 * fields and whether a field is dormant. Only sizes with a saved choice appear; every other size
 * follows the shared chart, so nothing here depends on a browser's personal size list.
 */
import type { LegendPosition } from '@opendata-ai/openchart-core';
import type { StudioProject } from '../project';
import { legendConflict, legendDormant, noteConflict } from '../social-layout';
import type { SocialTarget } from '../social-sizes';
import { chartOf } from '../spec-kind';

/** At most this many sizes, and this many note offsets per size, are listed. */
export const SOCIAL_CONTEXT_LIMITS: { readonly sizes: 8; readonly notesPerSize: 12 } = {
  sizes: 8,
  notesPerSize: 12,
};

/** One adjusted size: its saved definition and the choices that differ from the shared chart. */
export interface SocialSizeSummary {
  target: SocialTarget;
  noteOffsets?: { annotationId: string; dx: number; dy: number }[];
  /** Note offsets past {@link SOCIAL_CONTEXT_LIMITS}.notesPerSize, counted but not listed. */
  noteOffsetsOmitted?: number;
  legendPosition?: LegendPosition | 'auto';
  /** Set when the shared chart hides its legend, so the saved position draws nothing for now. */
  legendStatus?: 'hidden globally' | 'responsive position conflicts';
  noteStatus?: 'responsive notes replace the shared list';
}

/** The chart's adjusted sizes in saved order, cut to {@link SOCIAL_CONTEXT_LIMITS}. */
export interface SocialContext {
  sizes: SocialSizeSummary[];
  /** Adjusted sizes past {@link SOCIAL_CONTEXT_LIMITS}.sizes, counted but not listed. */
  sizesOmitted?: number;
}

/**
 * The adjusted sizes of `project`, or undefined when it has none.
 * @throws {Error} Never for a parsed project.
 */
export function socialContext(project: StudioProject): SocialContext | undefined {
  const layouts = project.socialLayouts ?? [];
  if (!layouts.length) return undefined;
  const chart = chartOf(project.spec);
  const sizes = layouts.slice(0, SOCIAL_CONTEXT_LIMITS.sizes).map((layout): SocialSizeSummary => {
    const notes = layout.noteOffsets ?? [];
    const omitted = notes.length - SOCIAL_CONTEXT_LIMITS.notesPerSize;
    return {
      target: { ...layout.target },
      ...(notes.length
        ? {
            noteOffsets: notes
              .slice(0, SOCIAL_CONTEXT_LIMITS.notesPerSize)
              .map(({ annotationId, dx, dy }) => ({ annotationId, dx, dy })),
          }
        : {}),
      ...(omitted > 0 ? { noteOffsetsOmitted: omitted } : {}),
      ...(layout.legendPosition === undefined ? {} : { legendPosition: layout.legendPosition }),
      ...(chart && notes.length && noteConflict(chart, layout.target)
        ? { noteStatus: 'responsive notes replace the shared list' as const }
        : {}),
      ...(chart && layout.legendPosition !== undefined && legendDormant(chart, layout.target)
        ? { legendStatus: 'hidden globally' as const }
        : chart &&
            layout.legendPosition !== undefined &&
            legendConflict(chart, layout.target, layout.legendPosition)
          ? { legendStatus: 'responsive position conflicts' as const }
          : {}),
    };
  });
  const sizesOmitted = layouts.length - SOCIAL_CONTEXT_LIMITS.sizes;
  return { sizes, ...(sizesOmitted > 0 ? { sizesOmitted } : {}) };
}

/** The heading the rendered context puts above the adjusted sizes. */
export const SOCIAL_CONTEXT_HEADING =
  'Social sizes with size-specific choices. Every other size, and every ordinary picture, embed and export, uses the shared chart. In Visualize, choose Social to change or reset placements for one size.';
