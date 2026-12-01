import type { StoreLocation } from '@openstudio/library/location';

/** Copy shared by the library and editor, keyed on where charts live. */
export function storeWords(location: StoreLocation) {
  const folder = location.kind === 'folder';
  return {
    stored: folder
      ? `Stored in ${location.path.replace(/\/$/, '')}/charts.`
      : 'Stored in this browser. Back up to keep them safe.',
    notSaved: folder
      ? "Your changes are not saved to the chart's file"
      : 'Your changes are not saved in this browser',
    full: folder ? 'This computer is out of disk space' : 'This browser is out of space',
    conflict: folder
      ? "This chart's file was changed outside this tab."
      : 'This chart was changed in another tab.',
    deleted: folder
      ? "This chart's file was deleted or moved."
      : 'This chart was deleted in another tab.',
    saveFailed: folder
      ? "OpenStudio could not write the chart's file."
      : 'This browser could not save the chart.',
    libraryFull: folder
      ? 'This computer is out of disk space; download a project or delete charts.'
      : 'This browser is out of space; download a project or delete charts.',
    libraryConflict: folder
      ? 'This chart changed outside this tab. Refresh the list and try again.'
      : 'This chart changed in another tab. Refresh the list and try again.',
    libraryMissing: folder
      ? 'This chart is no longer in the folder. Refresh the list.'
      : 'This chart is no longer in this browser. Refresh the list.',
    creationFull: folder
      ? 'The chart was not created. This computer is out of disk space; download a project or delete charts.'
      : 'The chart was not created. This browser is out of space; download a project or delete charts.',
    missing: folder ? 'That chart is not in the folder.' : 'That chart is not in this browser.',
    dataPrivacy: folder ? 'Your data stays on this computer.' : 'Your data stays in this browser.',
    // Match the HTTP wire's location-neutral not-found sentence for a folder.
    chartNotFound: (id: string) =>
      folder ? `There is no chart ${id}.` : `There is no chart ${id} in this browser.`,
    stopped: {
      title: 'OpenStudio on this computer stopped',
      body: 'Start it again; your edits are kept in this tab.',
    },
    linkedFile: 'Linked files are not opened.',
    outsideEditUndo: 'Undo: change made outside the editor',
    folderProblems: (names: string[]) => ({
      title:
        names.length === 1
          ? '1 file in charts was not opened'
          : `${names.length} files in charts were not opened`,
      body: 'Rename them to letters, digits and dashes.',
      names: [...names],
    }),
  };
}
