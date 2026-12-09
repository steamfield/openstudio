/**
 * The geography picker: a modal dialog that lists the bundled sets with their source lines and
 * how many of the table's rows each matches, preselects the best one, names the place column it
 * found, shows the data checks for the selected set, and applies the choice through the caller.
 */
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';
import type { BoundaryRun } from '../../../editor/commands/run-operation';
import { Dialog } from '../../../ui';

/** Props for {@link GeographyPicker}. */
export interface GeographyPickerProps {
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** Called when the author closes the dialog with Escape, Cancel or the close button, or after a choice applies. */
  onClose: () => void;
  /** The chart the map is for: its rows rank the sets and feed the data checks. */
  project: StudioProject;
  /**
   * The set the map draws now, selected when the dialog opens instead of the best-matching one.
   * Set from Refine's Change; absent from the gallery tile.
   */
  current?: BundledGeographyId;
  /**
   * Applies the chosen set: the tile runs `chartType.choose` and Refine runs `map.setGeography`,
   * each through `runOperationWithBoundaries`. While it is pending the primary button shows the set
   * loading; `applied` closes the dialog, `not-loaded` shows its sentence with Try again, `refused`
   * shows its sentence, and `dropped` changes nothing.
   */
  onChosen: (id: BundledGeographyId) => Promise<BoundaryRun>;
}

/** The dialog's title, which is also its accessible name. */
const TITLE = 'Choose a geography for the map';

/** The geography picker dialog, named "Choose a geography for the map". */
export function GeographyPicker({ isOpen, onClose }: GeographyPickerProps): JSX.Element {
  return (
    <Dialog title={TITLE} isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      {null}
    </Dialog>
  );
}
