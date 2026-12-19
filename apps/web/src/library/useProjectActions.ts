/** Connect project controls to the workspace's shared selection and undo notice. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import type { BatchResult } from '../charts/bulk-actions';
export interface ProjectControls {
  charts: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  current?: LibraryProject;
  canManage: boolean;
  onDownload: () => void;
  onComplete: (result: BatchResult) => void;
}
export interface ProjectActions {
  create(): void;
  move(charts: readonly ChartMeta[]): void;
  moveHere(): void;
  menu: import('react').ReactNode;
  note: import('react').ReactNode;
  dialogs: import('react').ReactNode;
}
export function useProjectActions(_options: ProjectControls): ProjectActions {
  return {
    create: () => {},
    move: () => {},
    moveHere: () => {},
    menu: null,
    note: null,
    dialogs: null,
  };
}
