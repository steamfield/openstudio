/** Project administration over the current chart library. */

import type { StoreLocation } from '@openstudio/library/location';
import type { LibraryProject, ProjectPatch } from '@openstudio/library/projects';
import type { ChartStore } from '@openstudio/library/types';
import type { BatchResult } from './bulk-actions';

export async function createLibraryProject(
  _store: ChartStore,
  _location: StoreLocation,
  _input: { name: string; note?: string },
): Promise<LibraryProject> {
  throw new Error('not implemented');
}
export async function updateLibraryProject(
  _store: ChartStore,
  _location: StoreLocation,
  _id: string,
  _patch: ProjectPatch,
): Promise<LibraryProject> {
  throw new Error('not implemented');
}
export async function deleteLibraryProject(
  _store: ChartStore,
  _location: StoreLocation,
  _project: LibraryProject,
  _trash: boolean,
): Promise<BatchResult> {
  throw new Error('not implemented');
}
