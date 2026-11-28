import type { DesignDiagnostic, SpecPatch } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane f. The checks list. Ports Inspector.tsx:270-290.
 *
 * Contract:
 * - `<section aria-label="Checks">` around Section "Checks" with meta
 *   "N open" (`failedChecks`), so the region, the heading "Checks" and the count
 *   stay findable.
 * - The help "Checks explain measurable issues. They never rewrite your finding."
 * - Without diagnostics, the empty copy of Inspector.tsx:273-278.
 * - Each item, separated by `line` rules: the message in `ink`, then
 *   `checkContext(item)` as a muted `type-caption` line, then a text Button
 *   "Preview fix" when it has a fix, which calls `onPreview(fix)`.
 */

/** Props for {@link ChecksSection}. */
export interface ChecksSectionProps {
  /** The checks the preview reported. */
  diagnostics: DesignDiagnostic[];
  /** How many of them failed. */
  failedChecks: number;
  /** Opens the fix dialog for a check's patch. */
  onPreview(patch: SpecPatch): void;
}

/** The checks section. */
export function ChecksSection({
  diagnostics,
  failedChecks,
  onPreview,
}: ChecksSectionProps): JSX.Element {
  void diagnostics;
  void failedChecks;
  void onPreview;
  return <div data-stub="ChecksSection" />;
}
