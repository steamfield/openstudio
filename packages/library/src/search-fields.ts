/** Search reads authored text and column headings without indexing cell values. */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { dataColumns } from '@openstudio/core/import/reading';
import { parseProject, type StudioProject } from '@openstudio/core/project';

/** Authored chart fields retained on a library row. */
export interface SearchFields {
  description: string;
  notes: string;
  source: string;
  byline: string;
  columns: string[];
}

/** Extracts the same labels the editor shows in Annotate. */
export function searchFields(project: StudioProject): SearchFields {
  const text = (key: 'subtitle' | 'footer' | 'source' | 'byline') => {
    const value = project.spec.chrome?.[key];
    const label = typeof value === 'string' ? value : value?.text;
    return typeof label === 'string' ? label : '';
  };
  return {
    description: text('subtitle'),
    notes: text('footer'),
    source: text('source'),
    byline: text('byline'),
    columns: dataColumns(project),
  };
}

/** Search fields of a stored body, or empty fields to keep a corrupt row title-searchable without retrying on every open. */
export function storedSearch(body: string, report: (error: Error) => void): SearchFields {
  let project: StudioProject;
  try {
    project = parseProject(body);
  } catch (error) {
    if (
      !(
        error instanceof SyntaxError ||
        error instanceof TypeError ||
        error instanceof ProjectFormatError ||
        error instanceof ImportRefusedError
      )
    )
      throw error;
    report(error);
    return { description: '', notes: '', source: '', byline: '', columns: [] };
  }
  return searchFields(project);
}
