/**
 * File chooser trigger for importing project files and backup zips into the library, with the
 * question asked before a zip adds copies to a library that already holds something.
 */

import { type JSX, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { isZipName } from '../charts/import-archive';
import { MAX_IMPORT_FILES } from '../charts/import-limits';
import { Button, Dialog, DialogPresence } from '../ui';

const ACCEPTED_PROJECT_TYPES = [
  '.json',
  '.studio.json',
  '.zip',
  'application/json',
  'application/zip',
] as const;

/** Props for {@link ImportProjects}. */
export interface ImportProjectsProps {
  /** Called with the selected project JSON and backup zip files. */
  onFiles: (files: File[]) => void;
  /** Asks before importing a zip, because its charts and projects may already be in the library. */
  confirmsCopies: boolean;
  /** Disables the button while an import is running. */
  isDisabled?: boolean;
}

/** Renders the Import projects button backed by a multi-file input. */
export function ImportProjects({
  onFiles,
  confirmsCopies,
  isDisabled,
}: ImportProjectsProps): JSX.Element {
  const [unconfirmed, setUnconfirmed] = useState<File[] | null>(null);

  function selectFiles(fileList: FileList | null) {
    if (isDisabled || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    // The import refuses an oversized selection whole, so there is nothing to confirm.
    const accepted = files.length <= MAX_IMPORT_FILES;
    if (confirmsCopies && accepted && files.some(({ name }) => isZipName(name)))
      setUnconfirmed(files);
    else onFiles(files);
  }

  return (
    <>
      <FileTrigger
        acceptedFileTypes={[...ACCEPTED_PROJECT_TYPES]}
        allowsMultiple
        onSelect={selectFiles}
      >
        <Button variant="ghost" isDisabled={isDisabled}>
          Import projects
        </Button>
      </FileTrigger>
      <DialogPresence>
        {unconfirmed && (
          <ImportCopiesDialog
            fileCount={unconfirmed.length}
            onCancel={() => setUnconfirmed(null)}
            onConfirm={() => {
              setUnconfirmed(null);
              onFiles(unconfirmed);
            }}
          />
        )}
      </DialogPresence>
    </>
  );
}

interface ImportCopiesDialogProps {
  fileCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Says what a zip adds and what it skips. Nothing has been written while it is open. */
function ImportCopiesDialog({ fileCount, onCancel, onConfirm }: ImportCopiesDialogProps) {
  return (
    <Dialog
      title="Add copies from this ZIP?"
      isOpen
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      actions={
        <>
          <Button onPress={onCancel}>Cancel</Button>
          <Button variant="primary" onPress={onConfirm}>
            Import copies
          </Button>
        </>
      }
    >
      <p>
        Charts and projects in a ZIP are added as copies, even if you have imported it before.
        Nothing already in your library is replaced.
      </p>
      <p>Themes identical to ones you already have are skipped.</p>
      {fileCount > 1 && <p>Your choice applies to all {fileCount} selected files.</p>}
    </Dialog>
  );
}
