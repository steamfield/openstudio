import type { ImportedData } from './document';
import type { StudioProject } from './project';

/** Selection shared by local files, worksheets, OpenData and the replace_data tool. */
export interface ReplacementInput {
  imported: ImportedData;
  mapping: Record<string, string>;
  keepExtra?: string[];
  renameMapped?: string[];
}

/** Sentences for the replacement preview and scoped consequences for explicit confirmation. */
export interface ReplacementReview {
  lines: string[];
  codes: string[];
}

/** A different period or unit needs an editorial decision even when both columns are numeric. */
export function headingChange(_target: string, _incoming: string): 'period' | 'unit' | undefined {
  throw new Error('Not implemented');
}

/** Compare the result of the actual replacement operation with the version it ran on. */
export function reviewReplacement(
  _before: StudioProject,
  _after: StudioProject,
  _input: ReplacementInput,
  _audience: 'editor' | 'agent',
): ReplacementReview {
  throw new Error('Not implemented');
}
