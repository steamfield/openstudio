import { parseProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { NewerProjectError } from '@openstudio/core/project-format/version';
import { recordFor, withThumbnail } from './chart-record';
import { damagedReason } from './read-chart';
import { thumbnailFor } from './thumbnail';
import type { ChartMeta } from './types';

/** Reads just the envelope version even when the rest of the project is damaged. */
function envelopeVersion(text: string): number | null {
  try {
    const value: unknown = JSON.parse(text);
    return isPlainObject(value) &&
      value.format === 'openchart-studio' &&
      typeof value.version === 'number' &&
      Number.isInteger(value.version)
      ? value.version
      : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/** Derives a library row from the exact project text stored on disk or sent over HTTP. */
export function deriveMeta(
  id: string,
  text: string,
  previous: ChartMeta | null,
  now: number,
): ChartMeta {
  const bytes = new TextEncoder().encode(text).length;
  let project: ReturnType<typeof parseProject>;
  try {
    project = parseProject(text);
  } catch (error) {
    const newer = error instanceof NewerProjectError;
    return {
      id,
      title: previous?.title ?? 'Untitled chart',
      typeLabel: previous?.typeLabel ?? 'Custom chart',
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      revision: previous?.revision ?? 0,
      bytes,
      formatVersion: envelopeVersion(text),
      status: newer ? 'newer' : 'damaged',
      statusReason: newer ? error.message : damagedReason(error),
    };
  }
  return {
    // Parsing can expand prepared rows beyond the save limit. Measure that project too,
    // but report the bytes of the original file.
    ...withThumbnail(recordFor(project, previous, now), thumbnailFor(project.spec)),
    id,
    bytes,
  };
}
