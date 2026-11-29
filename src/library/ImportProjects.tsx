/** File chooser trigger for importing project files and backup zips into the library. */

import type { JSX } from 'react';

/** Props for {@link ImportProjects}. */
export interface ImportProjectsProps {
  /** Called with the selected project JSON and backup zip files. */
  onFiles: (files: File[]) => void;
  /** Disables the button while an import is running. */
  isDisabled?: boolean;
}

/** Renders the Import projects button backed by a multi-file input. */
export function ImportProjects(_props: ImportProjectsProps): JSX.Element | null {
  return null;
}
