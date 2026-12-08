/** Supplies library and editor messages for each chart storage location. */
import type { ChartPerson } from '@openstudio/library/chart-person';
import type { StoreLocation } from '@openstudio/library/location';
import type { ChartMeta } from '@openstudio/library/types';
import type { AgentChange } from './library-events';

function folderProblems(names: string[]) {
  return {
    title:
      names.length === 1
        ? '1 file in charts was not opened'
        : `${names.length} files in charts were not opened`,
    body:
      names.length === 1
        ? 'Rename it to letters, digits and dashes.'
        : 'Rename them to letters, digits and dashes.',
    names: [...names],
  };
}

/** Copy shared by the library and editor, keyed on where charts live. */
export function storeWords(location: StoreLocation) {
  if (location.kind === 'server') return serverWords(location.host);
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
      ? "OpenStudio could not write the chart's file. Try again, or download the project."
      : 'This browser could not save the chart. Try again, or download the project.',
    libraryFailed: folder
      ? 'OpenStudio could not complete the request. Try again, or reload the page.'
      : 'Chart storage is not working. Reload the page and try again.',
    libraryStopped: 'OpenStudio on this computer stopped. Start it again, then try again.',
    libraryFull: folder
      ? 'This computer is out of disk space; download a project or delete charts.'
      : 'This browser is out of space; download a project or delete charts.',
    libraryConflict: folder
      ? 'This chart changed outside this tab. Refresh the list and try again.'
      : 'This chart changed in another tab. Refresh the list and try again.',
    libraryMissing: folder
      ? 'This chart is no longer in the folder. Refresh the list.'
      : 'This chart is no longer in this browser. Refresh the list.',
    missing: folder ? 'That chart is not in the folder.' : 'That chart is not in this browser.',
    recovery: folder
      ? 'Download the saved chart from the folder, or start a separate chart from an example.'
      : 'Download the saved chart from this browser, or start a separate chart from an example.',
    recoveryMissing: folder
      ? 'No saved chart is available in the folder.'
      : 'No saved chart is available in this browser.',
    dataPrivacy: folder ? 'Your data stays on this computer.' : 'Your data stays in this browser.',
    stopped: {
      title: 'OpenStudio on this computer stopped',
      body: 'Start it again; your edits are kept in this tab.',
    },
    folderProblems,
  };
}

function serverWords(host: string) {
  return {
    stored: `Stored on ${host}.`,
    notSaved: `Your changes are not saved to ${host}`,
    full: `${host} is out of disk space`,
    conflict: 'This chart was changed by someone else.',
    deleted: `This chart was deleted or moved on ${host}.`,
    saveFailed: `OpenStudio could not save the chart to ${host}. Try again, or download the project.`,
    libraryFailed: 'OpenStudio could not complete the request. Try again, or reload the page.',
    libraryStopped: `${host} is not answering. Try again in a moment.`,
    libraryFull: `${host} is out of disk space; download a project or delete charts.`,
    libraryConflict: 'This chart changed on the server. Refresh the list and try again.',
    libraryMissing: 'This chart is no longer on the server. Refresh the list.',
    missing: 'That chart is not on the server.',
    recovery:
      'Download the saved chart from the server, or start a separate chart from an example.',
    recoveryMissing: 'No saved chart is available on the server.',
    dataPrivacy: `Your data stays on ${host}.`,
    signedOut: {
      title: 'Signed out',
      body: 'Your edits are kept in this tab. Sign in again in a new tab, and they save here.',
      action: 'Sign in',
    },
    stopped: {
      title: `${host} is not answering`,
      body: 'Your edits are kept in this tab and save when it answers.',
    },
    folderProblems,
  };
}

/** The history label shared by outside chart reloads. */
export const OUTSIDE_EDIT_UNDO = 'change made outside the editor';

/** Names the outside change recorded in editor history. */
export function outsideEditLabel(change?: AgentChange, editor?: ChartPerson): string {
  if (!change?.changes.length)
    return editor ? `Change by ${personName(editor)}` : OUTSIDE_EDIT_UNDO;
  const label =
    change.changes.length === 1 ? change.changes[0].label : `${change.changes.length} changes`;
  return `${label} (${change.by}${editor ? ` for ${personName(editor)}` : ''})`;
}

/** Names the member recorded by the server, including a removed member. */
export function personName(person: ChartPerson): string {
  return person.name ?? 'a former member';
}

/** Names the saved edit that refused a write on an accounts server. */
export function conflictTitle(location: StoreLocation, current: ChartMeta): string {
  if (location.kind !== 'server' || !current.updatedBy) return storeWords(location).conflict;
  const name = personName(current.updatedBy);
  const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(
    current.updatedAt,
  );
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} changed this chart at ${time}.`;
}
