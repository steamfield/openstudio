/** The find-data request a search result hands to the editor on first open. */

import { isDatasetRef } from '@openstudio/core/assistant/find-data';
import { datasetPageUrl } from '@openstudio/core/opendata/query-origin';
import type { DatasetSummary } from './client';

/** The named groups an author chose to keep when asking for more periods. */
export interface FixedCohort {
  /** The column in the chart's current source that names the groups. */
  field: string;
  names: string[];
}

/** What the assistant is asked to find when the chart opens. */
export interface FindDataRequest {
  /** The author's search text. */
  question: string;
  /** An explicitly requested revision, kept outside the editor's initial data request. */
  revision?: true;
  /** The author's own messages behind this request, oldest first. Never a model's rewrite. */
  brief?: string[];
  /** Groups every result must keep until the author chooses another scope. */
  cohort?: FixedCohort;
  /** The author chose to see a single period over time. */
  trend?: true;
  /** The dataset the author picked, `provider/slug`. */
  dataset: string;
  /** What the search said about that dataset, so the editor can describe it without searching again. */
  summary: DatasetSummary;
}

/** Same-tab model sign-in keeps the pending request separate from credentials. */
export const FIND_DATA_RESUME_KEY = 'openstudio-openrouter-find-data';

/** Checks a request read from tab storage before passing it to the assistant. */
export function isFindDataRequest(value: unknown): value is FindDataRequest {
  if (
    !isRecord(value) ||
    typeof value.question !== 'string' ||
    (value.revision !== undefined && value.revision !== true) ||
    (value.trend !== undefined && value.trend !== true) ||
    typeof value.dataset !== 'string' ||
    !isDatasetRef(value.dataset) ||
    (value.brief !== undefined && !isTextList(value.brief)) ||
    (value.cohort !== undefined &&
      (!isRecord(value.cohort) ||
        typeof value.cohort.field !== 'string' ||
        !isTextList(value.cohort.names)))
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
function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
