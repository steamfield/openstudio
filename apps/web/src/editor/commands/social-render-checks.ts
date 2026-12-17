/**
 * Checks a drawn social frame against what it was asked to draw: its logical size, every credit
 * line the author wrote, and each size-specific adjustment. A failed check refuses the frame by
 * name rather than shipping an image that silently lost content (RFC 30 "Layout and raster
 * experiment", RFC 31 "Resolution and retrieval" step 4).
 */
import {
  type ChartLayout,
  computeLabelBounds,
  type Rect,
  type ResolvedChrome,
  type ResolvedLabel,
} from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '@openstudio/core/errors';
import type { SocialFrame } from '@openstudio/core/social-frame';
import type { SocialLayout } from '@openstudio/core/social-layout';
import type { SocialTarget } from '@openstudio/core/social-sizes';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';

/** How far a measured size may sit from the logical size, for subpixel layout quantization. */
const SIZE_TOLERANCE = 0.05;

const CREDIT_FIELDS = ['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer'] as const;
type CreditField = (typeof CREDIT_FIELDS)[number];

/**
 * Refuses a drawing whose measured size drifted from the frame's logical size.
 * @throws {ProjectFormatError} Naming the target with the drawn and requested sizes.
 */
export function checkDrawnSize(
  target: SocialTarget,
  frame: Pick<SocialFrame, 'width' | 'height'>,
  drawn: { width: number; height: number },
): void {
  if (
    Math.abs(drawn.width - frame.width) <= SIZE_TOLERANCE &&
    Math.abs(drawn.height - frame.height) <= SIZE_TOLERANCE
  )
    return;
  throw new ProjectFormatError(
    `${target.name} drew at ${cssPixels(drawn.width)} by ${cssPixels(drawn.height)} instead of ${cssPixels(frame.width)} by ${cssPixels(frame.height)}.`,
  );
}

/**
 * Refuses a drawing that dropped or shortened a credit line the spec asks for.
 * @throws {ProjectFormatError} Naming the target and the first missing line.
 */
export function checkCredits(
  target: SocialTarget,
  spec: SupportedSpec,
  drawn: ResolvedChrome,
): void {
  for (const [field, text] of requestedCredits(spec)) {
    if (plain(drawn[field]?.text ?? '') !== text)
      throw new ProjectFormatError(
        `${target.name} has no room for the ${field}. Choose a taller size or shorten it.`,
      );
  }
}

/** Every credit line with text, from chrome first and a chart's legacy title fields second. */
function requestedCredits(spec: SupportedSpec): [CreditField, string][] {
  const chart = chartOf(spec);
  const credits: [CreditField, string][] = [];
  for (const field of CREDIT_FIELDS) {
    const legacy = field === 'title' || field === 'subtitle' ? chart?.[field] : undefined;
    const text = plain(chromeText(spec.chrome?.[field]) || chromeText(legacy));
    if (text) credits.push([field, text]);
  }
  return credits;
}

function chromeText(value: string | { text?: string } | undefined): string {
  return typeof value === 'string' ? value : (value?.text ?? '');
}

function plain(text: string): string {
  return text.trim().replace(/\s+/gu, ' ');
}

function cssPixels(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * Refuses adjustments that belong to another target, or that the drawn chart does not show as
 * saved: a note that is gone, undrawn or cut off by the frame, or a legend that is missing or
 * somewhere else. A legend hidden globally keeps its position dormant and is not checked.
 * @throws {ProjectFormatError} Naming the target and the adjustment that failed.
 */
export function checkAdjustments(
  target: SocialTarget,
  frame: Pick<SocialFrame, 'spec' | 'width' | 'height'>,
  drawn: ChartLayout | null,
  layout: SocialLayout,
): void {
  if (!sameTarget(layout.target, target))
    throw new ProjectFormatError(
      `These adjustments belong to ${layout.target.name}, not ${target.name}.`,
    );
  const chart = chartOf(frame.spec);
  const adjusted = (layout.noteOffsets?.length ?? 0) > 0 || layout.legendPosition !== undefined;
  if (!adjusted) return;
  if (!chart || !drawn)
    throw new ProjectFormatError(`${target.name} adjustments apply to charts only.`);
  const bounds = { x: 0, y: 0, width: frame.width, height: frame.height };
  for (const { annotationId } of layout.noteOffsets ?? [])
    checkNote(target, chart.annotations ?? [], drawn, annotationId, bounds);
  const position = layout.legendPosition;
  if (position && position !== 'auto' && chart.legend?.show !== false)
    checkLegend(target, drawn, position, bounds);
}

function sameTarget(saved: SocialTarget, target: SocialTarget): boolean {
  return (
    saved.id === target.id &&
    saved.name === target.name &&
    saved.width === target.width &&
    saved.height === target.height &&
    saved.recipe === target.recipe
  );
}

/** @throws {ProjectFormatError} When the note is missing, undrawn, ambiguous or outside `frame`. */
function checkNote(
  target: SocialTarget,
  authored: readonly { type: string; id?: string }[],
  drawn: ChartLayout,
  annotationId: string,
  frame: Rect,
): void {
  if (!authored.some((note) => note.type === 'text' && note.id === annotationId))
    throw new ProjectFormatError(`${target.name} moves a note the chart no longer has.`);
  const matches = drawn.annotations.filter(
    (note) => note.type === 'text' && note.id === annotationId,
  );
  const label = matches.length === 1 ? matches[0].label : undefined;
  if (!label?.visible) throw new ProjectFormatError(`${target.name} cannot draw a note it moves.`);
  if (!inside(labelBounds(label), frame))
    throw new ProjectFormatError(
      `${target.name} cuts off the note “${plain(label.text)}”. Move it back inside the frame.`,
    );
}

/**
 * The engine's bounds for a drawn note. `computeLabelBounds` measures the unwrapped text, so a
 * wrapped note is measured line by line and stacked.
 */
function labelBounds(label: ResolvedLabel): Rect {
  const lines = label.lines ?? [];
  if (lines.length < 2) return computeLabelBounds(label);
  const measured = lines.map((text) => computeLabelBounds({ ...label, text, lines: undefined }));
  const left = Math.min(...measured.map(({ x }) => x));
  const right = Math.max(...measured.map(({ x, width }) => x + width));
  return {
    x: left,
    y: measured[0].y,
    width: right - left,
    height: measured.reduce((total, { height }) => total + height, 0),
  };
}

/** @throws {ProjectFormatError} When no legend is drawn at `position` inside `frame`. */
function checkLegend(
  target: SocialTarget,
  drawn: ChartLayout,
  position: string,
  frame: Rect,
): void {
  // A suppressed legend still reports a layout, with empty bounds.
  const legend = drawn.legends.find(({ bounds }) => bounds.width > 0 && bounds.height > 0);
  if (!legend || legend.position !== position || !inside(legend.bounds, frame))
    throw new ProjectFormatError(`${target.name} cannot draw the legend at the ${position}.`);
}

function inside(rect: Rect, frame: Rect): boolean {
  return (
    rect.x >= frame.x &&
    rect.y >= frame.y &&
    rect.x + rect.width <= frame.x + frame.width &&
    rect.y + rect.height <= frame.y + frame.height
  );
}
