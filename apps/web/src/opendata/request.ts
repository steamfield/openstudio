/** The find-data request a search result hands to the editor through `history.state`. */

import { isDatasetRef } from '@openstudio/core/assistant/find-data';
import { type DatasetSummary, datasetPageUrl } from './client';

/** What the assistant is asked to find when the chart opens. Plain JSON, so history can clone it. */
export interface FindDataRequest {
  /** The author's search text. */
  question: string;
  /** An explicitly requested revision, kept outside the editor's initial data request. */
  revision?: true;
  /** The dataset the author picked, `provider/slug`. */
  dataset: string;
  /** What the search said about that dataset, so the editor can describe it without searching again. */
  summary: DatasetSummary;
}

/** The `history.state` key that carries a `FindDataRequest` to the opened chart. */
export const FIND_DATA_STATE_KEY = 'findData';

/** Same-tab model sign-in keeps the pending request separate from credentials. */
export const FIND_DATA_RESUME_KEY = 'openstudio-openrouter-find-data';

/** Checks a request read from tab storage before passing it to the assistant. */
export function isFindDataRequest(value: unknown): value is FindDataRequest {
  if (
    !isRecord(value) ||
    typeof value.question !== 'string' ||
    (value.revision !== undefined && value.revision !== true) ||
    typeof value.dataset !== 'string' ||
    !isDatasetRef(value.dataset)
  )
    return false;
  const summary = value.summary;
  if (!isRecord(summary)) return false;
  return (
    ['ref', 'name', 'provider', 'slug', 'pageUrl'].every(
      (field) => typeof summary[field] === 'string',
    ) &&
    summary.ref === value.dataset &&
    `${summary.provider}/${summary.slug}` === value.dataset &&
    summary.pageUrl === datasetPageUrl(value.dataset) &&
    [
      'description',
      'descriptionLayman',
      'temporalGranularity',
      'geographicScope',
      'agency',
      'period',
      'lastUpdated',
    ].every((field) => summary[field] === undefined || typeof summary[field] === 'string') &&
    (summary.rows === undefined ||
      (typeof summary.rows === 'number' && Number.isFinite(summary.rows))) &&
    Array.isArray(summary.limitations) &&
    summary.limitations.every((item) => typeof item === 'string') &&
    Array.isArray(summary.views) &&
    summary.views.every((item) => typeof item === 'string') &&
    Array.isArray(summary.columns) &&
    summary.columns.every(
      (column) =>
        isRecord(column) &&
        typeof column.name === 'string' &&
        typeof column.type === 'string' &&
        (column.description === undefined || typeof column.description === 'string') &&
        Array.isArray(column.sampleValues),
    )
  );
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
