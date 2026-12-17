/**
 * Local choices for one chart and one portable social target: the saved shape, the responsive
 * branch each target draws, the derived spec for a target, and which saved choices a change to
 * the shared chart would lose.
 */
import {
  type Breakpoint,
  type ChartSpec,
  getBreakpoint,
  type LegendPosition,
  type TextAnnotation,
} from '@opendata-ai/openchart-core';
import { sameJson } from './document';
import { ProjectFormatError } from './errors';
import type { StudioProject } from './project';
import { type SocialTarget, socialGeometry } from './social-sizes';
import { chartOf, type SupportedSpec } from './spec-kind';

/** A saved replacement for one text note's offset, in logical CSS pixels from its computed position. */
export interface NoteOffset {
  annotationId: string;
  dx: number;
  dy: number;
}

/**
 * Only authored exceptions are persisted. A missing field inherits the shared chart; `auto` is an
 * explicit choice to let the engine place the legend, and a zero offset explicitly pins a note.
 */
export interface SocialLayout {
  target: SocialTarget;
  noteOffsets?: NoteOffset[];
  legendPosition?: LegendPosition | 'auto';
}

/** The OpenChart breakpoint a target draws at, from its logical width. */
export function socialBreakpoint(target: SocialTarget): Breakpoint {
  return getBreakpoint(socialGeometry(target).width);
}

/**
 * The text note `annotationId` names in the chart's base list, or undefined when no note, more
 * than one note, or a note of another type carries that id. Breakpoint lists are never searched:
 * a saved position belongs to the authored note.
 */
export function textNoteOf(chart: ChartSpec, annotationId: string): TextAnnotation | undefined {
  const matches = (chart.annotations ?? []).filter(({ id }) => id === annotationId);
  const [note] = matches;
  return matches.length === 1 && note.type === 'text' ? note : undefined;
}

/**
 * Why notes cannot be placed for `target`: the chart replaces its note list at that target's
 * breakpoint, so a saved base-list position would not draw. Undefined when nothing blocks them.
 */
export function noteConflict(chart: ChartSpec, target: SocialTarget): string | undefined {
  const breakpoint = socialBreakpoint(target);
  if (chart.overrides?.[breakpoint]?.annotations === undefined) return undefined;
  return `Notes on “${target.name}” follow the chart's ${breakpoint}-width note list, so this size can't move them. Reset its note positions or edit the notes globally.`;
}

/** Whether the legend is hidden at `target`'s breakpoint, which leaves a saved position dormant. */
export function legendDormant(chart: ChartSpec, target: SocialTarget): boolean {
  const override = chart.overrides?.[socialBreakpoint(target)]?.legend;
  return (override?.show ?? chart.legend?.show) === false;
}

/**
 * Why `position` cannot apply on `target`: the chart sets a different legend position for that
 * target's breakpoint. Undefined when nothing blocks it.
 */
export function legendConflict(
  chart: ChartSpec,
  target: SocialTarget,
  position: LegendPosition | 'auto',
): string | undefined {
  const breakpoint = socialBreakpoint(target);
  const responsive = chart.overrides?.[breakpoint]?.legend?.position;
  if (responsive === undefined || responsive === position) return undefined;
  return `The legend on “${target.name}” follows the chart's ${breakpoint}-width position, so this size can't place it. Reset its legend or change the position globally.`;
}

/** The chart behind `source`. @throws {ProjectFormatError} When `source` is a map or a table. */
function socialChart(source: SupportedSpec): ChartSpec {
  const chart = chartOf(source);
  if (!chart) throw new ProjectFormatError('Only charts can keep size layouts.');
  return chart;
}

/**
 * The note list with each saved offset in place of the note's own.
 * @throws {ProjectFormatError} When a saved id names no text note, or the target's breakpoint
 * replaces the note list.
 */
function placedNotes(chart: ChartSpec, layout: SocialLayout): ChartSpec['annotations'] {
  const { target, noteOffsets } = layout;
  if (!noteOffsets?.length) return chart.annotations;
  const conflict = noteConflict(chart, target);
  if (conflict) throw new ProjectFormatError(conflict);
  const byId = new Map(noteOffsets.map((offset) => [offset.annotationId, offset]));
  for (const { annotationId } of noteOffsets) {
    if (!textNoteOf(chart, annotationId))
      throw new ProjectFormatError(
        `“${target.name}” has a saved position for the note “${annotationId}”, which is not a text note on this chart.`,
      );
  }
  return chart.annotations?.map((note) => {
    const offset = note.id === undefined ? undefined : byId.get(note.id);
    return offset && note.type === 'text'
      ? { ...note, offset: { dx: offset.dx, dy: offset.dy } }
      : note;
  });
}

/**
 * The legend with the saved position, or the chart's own when nothing is saved or the legend is
 * hidden at this size.
 * @throws {ProjectFormatError} When the target's breakpoint sets a different legend position.
 */
function placedLegend(chart: ChartSpec, layout: SocialLayout): ChartSpec['legend'] {
  const { target, legendPosition } = layout;
  if (legendPosition === undefined || legendDormant(chart, target)) return chart.legend;
  const conflict = legendConflict(chart, target, legendPosition);
  if (conflict) throw new ProjectFormatError(conflict);
  const legend = { ...chart.legend };
  if (legendPosition === 'auto') delete legend.position;
  else legend.position = legendPosition;
  return legend;
}

/**
 * Derives the spec one target draws: `source` with each saved note offset replacing that note's
 * whole offset and the saved legend position applied, every other setting shared. Never writes
 * `source`, and never reads the previous target's result.
 * @throws {ProjectFormatError} When `source` is not a chart, a saved note is missing or no longer
 * a text note, or the chart's responsive settings at the target's breakpoint would hide a saved
 * choice.
 */
export function resolveSocialSpec(source: SupportedSpec, layout: SocialLayout): SupportedSpec {
  const chart = socialChart(source);
  const annotations = placedNotes(chart, layout);
  const legend = placedLegend(chart, layout);
  if (annotations === chart.annotations && legend === chart.legend) return chart;
  const resolved: ChartSpec = { ...chart };
  if (annotations !== undefined) resolved.annotations = annotations;
  if (legend !== undefined) resolved.legend = legend;
  return resolved;
}

/** The part of `layout` that `after` keeps no place for, or undefined when it keeps everything. */
function lostPart(
  layout: SocialLayout,
  chart: ChartSpec | null,
  kept: SocialLayout | undefined,
  original?: ChartSpec | null,
): SocialLayout | undefined {
  const keptNotes = new Set(kept?.noteOffsets?.map(({ annotationId }) => annotationId));
  const lostNotes = (layout.noteOffsets ?? []).filter(({ annotationId }) => {
    const next = chart && textNoteOf(chart, annotationId);
    if (!next || !keptNotes.has(annotationId)) return true;
    if (!original) return false;
    const old = textNoteOf(original, annotationId);
    return !old || !sameJson([old.x, old.y], [next.x, next.y]);
  });
  const lostLegend =
    layout.legendPosition !== undefined && (!chart || kept?.legendPosition === undefined);
  if (!lostNotes.length && !lostLegend) return undefined;
  return {
    target: layout.target,
    ...(lostNotes.length && { noteOffsets: lostNotes }),
    ...(lostLegend && { legendPosition: layout.legendPosition }),
  };
}

/**
 * The saved size choices in `before` that `after` would lose, one entry per affected target in
 * `before`'s order, holding only the lost fields with their saved values. A note is lost when
 * `after` has no single text note with its id in the base list (deleted, its id repeated, or
 * turned into another kind), or when `after` no longer stores its position. A legend choice is lost
 * when `after` no longer stores it or is not a chart. Reordering notes, editing their text or
 * moving them globally loses nothing. On a full spec replacement a reused ID must still point to
 * the same anchor, since the replacement may have come from a different chart. Empty when nothing is lost.
 *
 * A caller turns the entries into `social.reset` calls (`socialResets` in
 * `operations/social-guard.ts`) placed before the change in one batch, which then loses nothing.
 */
export function socialLosses(
  before: StudioProject,
  after: StudioProject,
  replacingSpec = false,
): SocialLayout[] {
  const chart = chartOf(after.spec);
  const kept = new Map(after.socialLayouts?.map((layout) => [layout.target.id, layout]));
  return (before.socialLayouts ?? []).flatMap(
    (layout) =>
      lostPart(
        layout,
        chart,
        kept.get(layout.target.id),
        replacingSpec ? chartOf(before.spec) : undefined,
      ) ?? [],
  );
}
