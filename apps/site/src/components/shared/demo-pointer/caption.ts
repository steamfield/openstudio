/**
 * What the playbar says while a script step acts on a control: the control's
 * label, and for a field the text typed so far. A caption mirrors a control
 * the reader may not have on screen, so its words are the control's own
 * accessible name unless the step carries a `caption`.
 */
import type { DemoStep } from './script';

/** The steps that act on a control, and so have a caption. */
export type CaptionedStep = Extract<DemoStep, { kind: 'click' | 'type' | 'drag' }>;

/** One control as the playbar mirrors it. */
export type DemoCaption =
  | { kind: 'press'; label: string }
  | { kind: 'type'; label: string; text: string }
  | { kind: 'drag'; label: string };

/**
 * The caption for `step` acting on `element`, or null when the control has no
 * name to show. A click on a text field mirrors the field with its current
 * value; a type step mirrors it with `typed`, the text entered so far.
 */
export function captionFor(
  _step: CaptionedStep,
  _element: HTMLElement,
  _typed?: string,
): DemoCaption | null {
  throw new Error('captionFor is not implemented');
}
