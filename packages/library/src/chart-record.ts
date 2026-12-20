/** Builds the stored metadata of readable charts: titles, sizes and thumbnails. */

import { CHART_TYPE_LABELS } from '@openstudio/core/chart-type';
import { isPendingData } from '@openstudio/core/pending-data';
import {
  type StudioProject,
  savedFormatVersion,
  serializeProjectWithSize,
} from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import { searchFields } from './search-fields';
import { thumbnailFor } from './thumbnail';
import type { ChartMeta } from './types';

/** Why a linked chart file is listed as damaged and cannot be downloaded. */
export const LINKED_FILE_REASON = 'Linked files are not opened.';

/** The chart's title text, with a fallback for empty titles. */
export function chartTitle(spec: SupportedSpec): string {
  const title = spec.chrome?.title;
  const value = typeof title === 'string' ? title : title?.text;
  return value?.trim() ? value : 'Untitled chart';
}

/**
 * Builds metadata for a readable project, retaining its identity and creation time on edit.
 * Pass the stored body's UTF-8 size when available. Otherwise measure the compact project.
 * A table still waiting for data carries `pendingData: true`; every other project omits the key.
 * @throws ImportRefusedError or TypeError if the compact project cannot be serialized.
 */
export function recordFor(
  project: StudioProject,
  previous: ChartMeta | null,
  now: number,
  bytes = serializeProjectWithSize(project).bytes,
): ChartMeta {
  return {
    id: previous?.id ?? crypto.randomUUID(),
    title: chartTitle(project.spec),
    typeLabel: CHART_TYPE_LABELS[project.chartType],
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    revision: previous?.revision ?? 0,
    bytes,
    formatVersion: savedFormatVersion(project),
    status: 'ok',
    search: searchFields(project),
    themeId: chartTheme(project).ref?.id,
    ...(isPendingData(project) && { pendingData: true }),
  };
}

/** Returns `meta` carrying `thumbnail`, or `meta` unchanged when there is no thumbnail. */
export function withThumbnail(meta: ChartMeta, thumbnail: string | null): ChartMeta {
  return thumbnail ? { ...meta, thumbnail } : meta;
}

/**
 * Builds metadata for a chart about to be stored for the first time, under a fresh id,
 * with its generated thumbnail when the chart has one. Pass the compact body's UTF-8 size
 * when it has already been serialized.
 * @throws ImportRefusedError or TypeError if the compact project cannot be serialized.
 */
export function newChartMeta(project: StudioProject, now: number, bytes?: number): ChartMeta {
  return withThumbnail(recordFor(project, null, now, bytes), thumbnailFor(project.spec));
}
