/** Words the notice that follows a backup or an import of project files. */

import type { ImportProjectFailure, ImportProjectsResult } from '../charts/import-projects';
import type { NoticeTone } from '../ui';

/** A notice for the library: a summary title, a next step, and the per-file reasons. */
export interface BackupFeedback {
  tone: NoticeTone;
  /** The summary, such as "37 files could not be imported". */
  title: string;
  /** What to do next, or null when nothing is left to do. */
  body: string | null;
  /** Every file that was refused, with its reason. */
  reasons: ImportProjectFailure[];
}

/** The most per-file reasons a notice lists before "and N more". */
export const MAX_LISTED_REASONS = 10;

/** A notice that needs no per-file reasons. */
export function plainFeedback(
  tone: NoticeTone,
  title: string,
  body: string | null = null,
): BackupFeedback {
  return { tone, title, body, reasons: [] };
}

/** The notice for an import: a plain summary when every file went in, else the refused files. */
export function importFeedback(
  result: Pick<ImportProjectsResult, 'created' | 'failed'>,
  themes = 0,
  copied: string[] = [],
): BackupFeedback {
  const imported = result.created.length;
  const chartWord = imported === 1 ? 'chart' : 'charts';
  const refused = result.failed.length;
  const summary = [
    ...(imported ? [`${imported} ${chartWord}`] : []),
    ...(themes ? [`${themes} ${themes === 1 ? 'theme' : 'themes'}`] : []),
  ].join(' and ');
  const copies = copied.map((name) => `“${name}” was imported as “Copy of ${name}”.`).join(' ');
  if (refused === 0) {
    return plainFeedback(
      'info',
      summary ? `Imported ${summary}.` : 'No charts found in the selected files.',
      copies || null,
    );
  }
  const body = summary
    ? `Imported ${summary}. Check the files below, then import them again.${copies ? ` ${copies}` : ''}`
    : 'No charts were imported. Check the files below, then try again.';
  return {
    tone: !summary ? 'danger' : 'warning',
    title: `${refused} ${refused === 1 ? 'file' : 'files'} could not be imported`,
    body,
    reasons: result.failed,
  };
}
