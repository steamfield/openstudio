/**
 * The size dialog's field checks: the raw text a person typed, read into a name and two pixel
 * counts with one sentence per field that is wrong, plus the ratio readout beside them.
 */

import type { SocialTarget } from '@openstudio/core/social-sizes';
import { socialName } from '@openstudio/core/social-sizes';
import { isSocialNameTaken } from './state/social-preset-records';

/** The fields as typed, kept as text so a half-typed number is never clamped or reverted. */
export interface SizeDraft {
  name: string;
  width: string;
  height: string;
}

/** One sentence per field that cannot be saved as typed. */
export interface SizeDraftErrors {
  name?: string;
  width?: string;
  height?: string;
}

/** The smallest and largest side, in final pixels. */
export const MIN_SIDE = 320;
export const MAX_SIDE = 2400;
const MAX_NAME_LENGTH = 48;
/** Reduced ratios with a term past this read better as a decimal, as 1200 by 628 does. */
const MAX_RATIO_TERM = 32;

const PIXELS_ERROR = `Use whole pixels from ${MIN_SIDE} to ${MAX_SIDE}.`;

/** The pixel count typed in `text`, or undefined unless it is decimal digits within range. */
export function draftPixels(text: string): number | undefined {
  if (!/^[0-9]{1,4}$/.test(text.trim())) return undefined;
  const pixels = Number(text.trim());
  return pixels >= MIN_SIDE && pixels <= MAX_SIDE ? pixels : undefined;
}

function nameError(
  name: string,
  presets: readonly SocialTarget[],
  ownId: string | undefined,
): string | undefined {
  if (/[\p{Cc}\p{Bidi_Control}]/u.test(name)) return 'Remove control characters from the name.';
  const clean = socialName(name);
  if (!clean) return 'Enter a name for this size.';
  if (Array.from(clean).length > MAX_NAME_LENGTH)
    return `Use at most ${MAX_NAME_LENGTH} characters for the name.`;
  if (isSocialNameTaken(clean, presets, ownId))
    return `“${clean}” is already a size. Choose another name.`;
  return undefined;
}

/**
 * Checks every field of a draft against the saved sizes.
 * @param ownId The saved size whose name the draft may keep, when renaming it in place.
 */
export function sizeDraftErrors(
  draft: SizeDraft,
  presets: readonly SocialTarget[],
  ownId?: string,
): SizeDraftErrors {
  const errors: SizeDraftErrors = {};
  const name = nameError(draft.name, presets, ownId);
  if (name) errors.name = name;
  if (draftPixels(draft.width) === undefined) errors.width = PIXELS_ERROR;
  if (draftPixels(draft.height) === undefined) errors.height = PIXELS_ERROR;
  return errors;
}

function greatestDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestDivisor(b, a % b);
}

/** The shape of a frame, as `4:5`, or as `1.91:1` when the reduced terms are unwieldy. */
export function socialRatio(width: number, height: number): string {
  const divisor = greatestDivisor(width, height);
  const across = width / divisor;
  const down = height / divisor;
  if (across <= MAX_RATIO_TERM && down <= MAX_RATIO_TERM) return `${across}:${down}`;
  return width >= height ? `${(width / height).toFixed(2)}:1` : `1:${(height / width).toFixed(2)}`;
}
