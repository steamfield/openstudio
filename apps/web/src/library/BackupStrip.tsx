/** The library's backup and project import notice strip. */

import type { JSX } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { storeWords } from '../charts/store-words';
import { Button } from '../ui';
import { ImportProjects } from './ImportProjects';

/** Props for {@link BackupStrip}. */
export interface BackupStripProps {
  /** Starts downloading a backup zip of all charts in the library. */
  onBackupAll: () => void;
  /** Receives selected project files and backup zip archives to import. */
  onImportFiles: (files: File[]) => void;
  /** Asks before a zip adds copies; true when the library holds something or could not be read. */
  confirmsCopies: boolean;
  /** Disables Back up all while a backup archive is being built. */
  isBackingUp?: boolean;
  /** Disables Import projects while an import is running. */
  isImporting?: boolean;
}

/** Shows the browser-storage reminder with Back up all and Import projects actions. */
export function BackupStrip({
  onBackupAll,
  onImportFiles,
  confirmsCopies,
  isBackingUp,
  isImporting,
}: BackupStripProps): JSX.Element {
  const { location } = useChartStore();
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-2 px-4 py-3">
      <p className="type-caption w-full wrap-anywhere text-muted">{storeWords(location).stored}</p>
      <Button isDisabled={isBackingUp} onPress={onBackupAll}>
        Back up all
      </Button>
      <ImportProjects
        isDisabled={isImporting}
        confirmsCopies={confirmsCopies}
        onFiles={onImportFiles}
      />
    </div>
  );
}
