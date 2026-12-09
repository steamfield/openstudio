/**
 * The upload dialog, opened from the geography picker's "Upload boundaries" row: choose or drop a
 * GeoJSON or TopoJSON file, see its shapes and pick the field that names each region, then use
 * the boundaries through `map.uploadGeography`. Laid out by the `MapUpload` board.
 *
 * Not built yet: the dialog shows its title and a line saying so, with Back and Cancel.
 */
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';
import { Button, Dialog } from '../../../ui';

/** Props for {@link UploadBoundaries}. */
export interface UploadBoundariesProps {
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** The chart the boundaries are for: its place column counts each field's matches. */
  project: StudioProject;
  /** The map type to make when the chart is not a map yet, from the tile that opened the picker. */
  type: UploadMapType;
  /** Back: closes this dialog and reopens the geography picker. */
  onBack: () => void;
  /** Called when the author closes the dialog with Escape or Cancel, or after the upload applies. */
  onClose: () => void;
}

/** The dialog's title, which is also its accessible name. */
const TITLE = 'Upload boundaries';

/** The upload dialog, named "Upload boundaries". */
export function UploadBoundaries({
  isOpen,
  onBack,
  onClose,
}: UploadBoundariesProps): JSX.Element | null {
  if (!isOpen) return null;
  return (
    <Dialog
      title={TITLE}
      isOpen
      onOpenChange={(open) => !open && onClose()}
      actions={
        <>
          <Button onPress={onBack}>Back</Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <p>Each shape in the file becomes a region your rows can match.</p>
    </Dialog>
  );
}
