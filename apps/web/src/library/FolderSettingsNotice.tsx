/** The standing condition shown while the folder's `openstudio.json` can't be used as written. */

import { useFolderSettings } from '../store/folder-settings';
import { Notice } from '../ui';

/** Shows the server's sentence about the settings file. It leaves once the file is fixed. */
export function FolderSettingsNotice() {
  const { problem } = useFolderSettings();
  return problem === null ? null : <Notice tone="warning" title={problem} />;
}
