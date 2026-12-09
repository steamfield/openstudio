/**
 * The geography picker's "In this chart" row for a map drawn on uploaded boundaries: the file's
 * name, In use, and "Saved in this chart. Source: your file", with the warning that choosing a
 * bundled set removes the upload and drops the places matched by hand (`MapUpload` board).
 *
 * Not built yet: it draws nothing.
 */
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';

/** Props for {@link UploadedSetRow}. */
export interface UploadedSetRowProps {
  /** The chart the picker is for; the row shows only when its map is on uploaded boundaries. */
  project: StudioProject;
}

/** The uploaded set the chart draws on, above the bundled sets, or nothing. */
export function UploadedSetRow(_props: UploadedSetRowProps): JSX.Element | null {
  return null;
}
