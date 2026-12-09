/**
 * The geography picker's "In this chart" row for a map drawn on uploaded boundaries: the file's
 * name, In use, and "Saved in this chart. Source: your file", with the warning that choosing a
 * bundled set removes the upload and drops the places matched by hand (`MapUpload` board). While no
 * bundled set is chosen the upload is the selection and carries the list's check.
 */
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { Icon, Notice } from '../../../ui';

/** Props for {@link UploadedSetRow}. */
export interface UploadedSetRowProps {
  /** The chart the picker is for; the row shows only when its map is on uploaded boundaries. */
  project: StudioProject;
  /** Whether no bundled set is selected, so the upload is the picker's selection. */
  selected: boolean;
}

/** The warning above the row. */
export const BUNDLED_REPLACES_UPLOAD =
  'Choosing a bundled set removes the uploaded boundaries and the places matched by hand. Undo brings both back.';

/** The uploaded set the chart draws on, above the bundled sets, or nothing. */
export function UploadedSetRow({ project, selected }: UploadedSetRowProps): JSX.Element | null {
  const source = project.geography?.source;
  if (source?.kind !== 'embedded' || !mapOf(project.spec)) return null;
  const name = source.name ?? 'Your boundaries';
  return (
    <section aria-label="In this chart" className="grid gap-2">
      <Notice tone="warning" title="These boundaries are your own">
        {BUNDLED_REPLACES_UPLOAD}
      </Notice>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 border-b border-line py-2">
        <span className="type-data truncate text-ink" title={name}>
          {name}
        </span>
        <span className="type-caption text-ink">
          In use{selected && <span className="sr-only"> (selected)</span>}
        </span>
        <span className="flex w-icon justify-end">{selected && <Icon name="check" />}</span>
        <span className="type-caption col-span-3 text-muted">
          Saved in this chart. Source: your file
        </span>
      </div>
    </section>
  );
}
