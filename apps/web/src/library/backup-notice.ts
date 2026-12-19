/** Words the notice that follows a backup or an import of project files. */

import type { StoreLocation } from '@openstudio/library/location';
import type { ImportProjectFailure, ImportProjectsResult } from '../charts/import-projects';
import { themeWords } from '../themes/theme-words';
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
  /** Backup theme reasons already name their theme in the sentence. */
  prefixNames?: boolean;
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
  result: Pick<ImportProjectsResult, 'created' | 'failed' | 'filingIssues'>,
  themes = 0,
  copied: { from: string; to: string }[] = [],
  identical: string[] = [],
  location: StoreLocation = { kind: 'browser' },
): BackupFeedback {
  const imported = result.created.length;
  const chartWord = imported === 1 ? 'chart' : 'charts';
  const refused = result.failed.length;
  const summary = [
    ...(imported ? [`${imported} ${chartWord}`] : []),
    ...(themes ? [`${themes} ${themes === 1 ? 'theme' : 'themes'}`] : []),
  ].join(' and ');
  const copies = copied.map(({ from, to }) => `“${from}” was imported as “${to}”.`).join(' ');
  const skipped = identical.map(themeWords(location).identical).join(' ');
  const notes = [copies, skipped].filter(Boolean).join(' ');
  if (result.filingIssues?.length) {
    const advice = [summary && `Imported ${summary}.`, 'Check the projects in All charts.', notes]
      .filter(Boolean)
      .join(' ');
    return {
      tone: 'warning',
      title: refused
        ? 'Some files and project details could not be imported'
        : 'Some project details could not be restored',
      body: advice,
      reasons: [...result.failed, ...result.filingIssues],
    };
  }
  if (refused === 0) {
    return plainFeedback(
      'info',
      summary ? `Imported ${summary}.` : skipped || 'No charts found in the selected files.',
      summary ? notes || null : null,
    );
  }
  const body = summary
    ? `Imported ${summary}. Check the files below, then import them again.${notes ? ` ${notes}` : ''}`
    : 'No charts were imported. Check the files below, then try again.';
  return {
    tone: !summary ? 'danger' : 'warning',
    title: `${refused} ${refused === 1 ? 'file' : 'files'} could not be imported`,
    body,
    reasons: result.failed,
  };
}
