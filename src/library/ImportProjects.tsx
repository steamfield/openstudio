/** File chooser trigger for importing project files and backup zips into the library. */

import type { JSX } from 'react';
import { FileTrigger } from 'react-aria-components';
import { Button } from '../ui';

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
  /** Disables the button while an import is running. */
  isDisabled?: boolean;
}

/** Renders the Import projects button backed by a multi-file input. */
export function ImportProjects({ onFiles, isDisabled }: ImportProjectsProps): JSX.Element {
  function selectFiles(fileList: FileList | null) {
    if (isDisabled || !fileList || fileList.length === 0) return;
    onFiles(Array.from(fileList));
  }

  return (
    <FileTrigger
      acceptedFileTypes={[...ACCEPTED_PROJECT_TYPES]}
      allowsMultiple
      onSelect={selectFiles}
    >
      <Button variant="ghost" isDisabled={isDisabled}>
        Import projects
      </Button>
    </FileTrigger>
  );
}
