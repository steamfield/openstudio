import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../Preview';
import type { BadgeTone } from '../ui';
import type { EditorState, ExportFormat } from './state';

/** Values the editor derives from its state. Pure, and safe to memoize. */

/** The save state as the top bar's badge shows it. */
export interface SaveBadge {
  /** The status word. */
  label: 'Draft' | 'Saving' | 'Saved' | 'Not saved';
  /** The badge's marker and color. */
  tone: BadgeTone;
}

/** The current document's visualization. */
export function selectSpec(_state: EditorState): SupportedSpec {
  throw new Error('not implemented');
}

/** The visualization's title text, or "Untitled visualization" when it has none. */
export function selectTitle(_spec: SupportedSpec): string {
  throw new Error('not implemented');
}

/** Whether the visualization is a table. */
export function selectIsTable(_spec: SupportedSpec): boolean {
  throw new Error('not implemented');
}

/** The sorted, unique four-digit years on a chart's temporal x field; empty for anything else. */
export function selectYears(_spec: SupportedSpec): string[] {
  throw new Error('not implemented');
}

/** The year the preview runs through: `previewYear` when it is one of `years`, else the last year. */
export function selectSelectedYear(
  _years: string[],
  _previewYear: string | null,
): string | undefined {
  throw new Error('not implemented');
}

/**
 * The spec the canvas shows: rows up to `previewYear` with the subtitle noting
 * it, or `spec` itself (the same object) when nothing is filtered.
 */
export function selectPreviewSpec(
  _spec: SupportedSpec,
  _previewYear: string | null,
): SupportedSpec {
  throw new Error('not implemented');
}

/** How many checks failed; checks that could not run do not count. */
export function selectFailedChecks(_diagnostics: DesignDiagnostic[]): number {
  throw new Error('not implemented');
}

/** The save badge: "Not saved" whenever autosave is blocked or the last save failed. */
export function selectSaveBadge(_state: EditorState): SaveBadge {
  throw new Error('not implemented');
}

/** The format an export produces: always CSV for a table. */
export function selectExportFormat(_state: EditorState): ExportFormat {
  throw new Error('not implemented');
}

/** The Publish link's name: "Publish", "Publish, 1 check" or "Publish, N checks". */
export function selectPublishLabel(_failedChecks: number): string {
  throw new Error('not implemented');
}
