/** Display preferences for one place on this device. */
import type { LibraryPlace, LibrarySort } from './query';
export interface ViewPreference {
  grid: boolean;
  sort?: LibrarySort;
}
export function readView(_place: LibraryPlace): ViewPreference {
  return { grid: false };
}
export function saveView(_place: LibraryPlace, _prefs: ViewPreference): void {
  return;
}
