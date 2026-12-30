/**
 * Checks a drawn social frame against what it was asked to draw: its logical size, every credit
 * line the author wrote, and each size-specific adjustment. A failed check refuses the frame by
 * name rather than shipping an image that silently lost content (RFC 30 "Layout and raster
 * experiment", RFC 31 "Resolution and retrieval" step 4). Key text too small to read on a phone
 * is reported, not refused.
 */
import {
  type ChartLayout,
  computeLabelBounds,
  type Rect,
  type ResolvedChrome,
  type ResolvedLabel,
} from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '@openstudio/core/errors';
import { noteOverlaps } from '@openstudio/core/render-report/note-overlap';
import type { SocialFrame } from '@openstudio/core/social-frame';
import { legendDormant, type SocialLayout } from '@openstudio/core/social-layout';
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

/** Whether a requested credit has a line cap, whose effect only the drawn text shows. */
export function hasCappedCredit(spec: SupportedSpec, drawn: ResolvedChrome): boolean {
  return requestedCredits(spec).some(([field]) => drawn[field]?.maxLines !== undefined);
}

/**
 * Refuses a drawing whose rendered credit text is not the whole resolved line. The engine resolves
 * the full text and the renderer then drops lines past `maxLines` and ends the last with an
 * ellipsis, so `drawing` must be the engine's own SVG for this frame.
 * @throws {ProjectFormatError} Naming the target and the first shortened line.
 */
export function checkDrawnCredits(
  target: SocialTarget,
  spec: SupportedSpec,
  resolved: ResolvedChrome,
  drawing: ParentNode,
): void {
  for (const [field] of requestedCredits(spec)) {
    const element = resolved[field];
    const text = drawing.querySelector(`text[data-chrome-key="${field}"]`);
    if (!element || !text)
      throw new ProjectFormatError(
        `${target.name} has no room for the ${field}. Choose a taller size or shorten it.`,
      );
    // Wrapped lines are separate tspans and an eyebrow is drawn in capitals.
    if (glyphs(text.textContent ?? '') !== glyphs(`${element.prefix ?? ''}${element.text}`))
      throw new ProjectFormatError(
        `${target.name} cuts the ${field} short at its line limit. Shorten it or choose a wider size.`,
      );
  }
}

function glyphs(text: string): string {
  return text.replace(/\s+/gu, '').toUpperCase();
}

/** How wide a phone shows a social image, and the smallest key text size that reads there. */
const PHONE_WIDTH = 390;
const SMALL_TEXT = 10;

/** The drawn text a reader needs, by the name a notice gives it. */
const KEY_TEXT = [
  { part: 'title', plural: false, selector: 'text[data-chrome-key="title"]' },
  { part: 'subtitle', plural: false, selector: 'text[data-chrome-key="subtitle"]' },
  { part: 'axis labels', plural: true, selector: '.oc-axis text' },
  { part: 'legend', plural: false, selector: '.oc-legend text' },
] as const;

/**
 * A notice naming the smallest key text in `drawing` when it shows below 10 px with the image 390
 * px wide, or undefined when all of it reads at 10 px or more. Key text is the title, subtitle,
 * axis labels and legend; sources, footers and notes are left out. Sizes are the font sizes the
 * engine drew, scaled by the frame's density and the phone's width.
 */
export function smallKeyText(
  target: SocialTarget,
  frame: Pick<SocialFrame, 'density'>,
  drawing: ParentNode,
): string | undefined {
  const scale = (frame.density * PHONE_WIDTH) / target.width;
  let smallest: { key: (typeof KEY_TEXT)[number]; size: number } | undefined;
  for (const key of KEY_TEXT)
    for (const text of drawing.querySelectorAll<SVGTextElement>(key.selector)) {
      if (!text.textContent?.trim()) continue;
      const size = Number.parseFloat(text.style.fontSize) * scale;
      if (size < SMALL_TEXT && (!smallest || size < smallest.size)) smallest = { key, size };
    }
  if (!smallest) return undefined;
  const { part, plural } = smallest.key;
  // Rounded down, so a size just under 10 never reads as 10.0.
  const shown = (Math.floor(smallest.size * 10) / 10).toFixed(1);
  return `At ${PHONE_WIDTH} px wide, the ${part} in ${target.name} ${plural ? 'read' : 'reads'} at ${shown} px, below ${SMALL_TEXT} px. Larger theme text sizes keep ${plural ? 'them' : 'it'} readable on a phone.`;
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
 * saved: a note that is gone, undrawn, demoted to a numbered footnote or cut off by the frame, or
 * a legend that is missing or somewhere else. A legend hidden globally or at the target's
 * breakpoint keeps its position dormant and is not checked.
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
  if (position && position !== 'auto' && !legendDormant(chart, target))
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

/**
 * @throws {ProjectFormatError} When the note is missing, undrawn, ambiguous, demoted to a footnote
 * or outside `frame`.
 */
function checkNote(
  target: SocialTarget,
  authored: readonly { type: string; id?: string; text?: string }[],
  drawn: ChartLayout,
  annotationId: string,
  frame: Rect,
): void {
  const note = authored.find((note) => note.type === 'text' && note.id === annotationId);
  if (!note) throw new ProjectFormatError(`${target.name} moves a note the chart no longer has.`);
  const matches = drawn.annotations.filter(
    (note) => note.type === 'text' && note.id === annotationId,
  );
  // A demoted note keeps a visible label for its numbered dot; its text moves to the chrome.
  if (
    matches.some(({ footnoteIndex }) => footnoteIndex !== undefined) ||
    drawn.chrome.footnotes?.some(({ id }) => id === annotationId)
  )
    throw new ProjectFormatError(
      `${target.name} turns the note “${plain(note.text ?? '')}” into a numbered footnote. Move it clear of the other notes or choose a larger size.`,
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

/** Names the size being reviewed, since a clear note can cover data in a narrower frame. */
export function socialNoteWarning(
  target: SocialTarget,
  drawn: ChartLayout | null,
): string | undefined {
  if (!drawn) return undefined;
  const messages = noteOverlaps(drawn).map(({ message }) => message);
  return messages.length ? `${target.name}. ${messages.join(' ')}` : undefined;
}
