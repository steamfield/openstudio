/** Connect project controls to the workspace's shared selection and undo notice. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useRef, useState } from 'react';
import { formatAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { actOnCharts, type BatchResult } from '../charts/bulk-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import {
  createLibraryProject,
  deleteLibraryProject,
  updateLibraryProject,
} from '../charts/project-actions';
import type { MoveChoice } from './MovePicker';
import type { ProjectFormValues } from './ProjectForm';

/** Data and permissions supplied by the current library page. */
export interface ProjectControls {
  charts: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  current?: LibraryProject;
  memberId?: string;
  canManage: boolean;
  onDownload: () => void;
  onComplete: (result: BatchResult) => void;
}

/** The active dialog and handlers shared by the project menu, library rows and rail. */
export type ProjectActions = ReturnType<typeof useProjectActions>;

type Open =
  | { kind: 'create'; charts?: readonly ChartMeta[]; name?: string }
  | { kind: 'rename' }
  | { kind: 'delete' }
  | { kind: 'move'; charts: readonly ChartMeta[] }
  | { kind: 'choose' };

/**
 * Owns the one open project dialog, the note editor and a single write at a time. A refused save
 * keeps its dialog open with the reason; a write that partly worked reports through `onComplete`.
 */
export function useProjectActions(options: ProjectControls) {
  const { charts, current, onComplete } = options;
  const { store, location: where } = useChartStore();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState<Open>();
  const [error, setError] = useState('');
  const [noteFor, setNoteFor] = useState<string>();
  const live = charts.filter((c) => c.deletedAt === undefined);
  const counts = new Map<string, number>();
  for (const c of live)
    if (c.projectId) counts.set(c.projectId, (counts.get(c.projectId) ?? 0) + 1);
  const members = current ? live.filter((c) => c.projectId === current.id) : [];

  const show = (next: Open | undefined) => {
    setError('');
    setOpen(next);
  };
  async function run(work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      const detail = libraryFailureDetail(cause, where);
      if (detail === libraryFailureDetail(undefined, where))
        console.error('A project action failed.', cause);
      setError(detail);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  /** Moves charts and reports through the shared notice, then closes whatever asked for it. */
  const moveInto = (selected: readonly ChartMeta[], projectId: string | null) =>
    run(async () => {
      const result = await actOnCharts(store, where, selected, { kind: 'move', projectId });
      show(undefined);
      onComplete(result);
    });

  const create = (values: ProjectFormValues, moving?: readonly ChartMeta[]) =>
    run(async () => {
      const project = await createLibraryProject(store, where, values);
      show(undefined);
      if (!moving?.length) {
        window.location.hash = formatAppRoute({
          name: 'library',
          place: { projectId: project.id },
        });
        return;
      }
      // The project exists now, so a failed move is reported rather than offering the form again.
      try {
        onComplete(
          await actOnCharts(store, where, moving, { kind: 'move', projectId: project.id }),
        );
      } catch (cause) {
        onComplete({
          message: `Created ${project.name}. ${libraryFailureDetail(cause, where)}`,
          failed: moving.map(({ id }) => id),
        });
      }
    });

  const archive = (project: LibraryProject, archived: boolean) => {
    if (busy.current) return;
    const verb = (value: boolean) => (value ? 'Archived' : 'Unarchived');
    const flip = async (value: boolean): Promise<BatchResult> => {
      await updateLibraryProject(store, where, project.id, { archived: value });
      return {
        message: `${verb(value)} ${project.name}.`,
        failed: [],
        undo: value === archived ? () => flip(!value) : undefined,
      };
    };
    busy.current = true;
    setPending(true);
    flip(archived)
      .then(onComplete, (cause) =>
        onComplete({ message: libraryFailureDetail(cause, where), failed: [] }),
      )
      .finally(() => {
        busy.current = false;
        setPending(false);
      });
  };

  const choose = (selected: readonly ChartMeta[], choice: MoveChoice) => {
    if (choice.kind === 'new') show({ kind: 'create', charts: selected, name: choice.name });
    else void moveInto(selected, choice.kind === 'none' ? null : choice.projectId);
  };

  return {
    ...options,
    open,
    pending,
    error,
    counts,
    members,
    create: () => show({ kind: 'create' }),
    move: (selected: readonly ChartMeta[]) => {
      if (selected.length) show({ kind: 'move', charts: selected });
    },
    moveHere: () => {
      if (current && !current.archived) show({ kind: 'choose' });
    },
    show,
    choose,
    moveInto,
    archive,
    submit: create,
    clearError: () => setError(''),
    noteFor,
    editNote: (id?: string) => {
      setError('');
      setNoteFor(id);
    },
    saveNote: (project: LibraryProject, note: string) =>
      run(async () => {
        if (note !== project.note) await updateLibraryProject(store, where, project.id, { note });
        setNoteFor(undefined);
      }),
    rename: (project: LibraryProject, name: string) =>
      run(async () => {
        await updateLibraryProject(store, where, project.id, { name });
        show(undefined);
      }),
    remove: (project: LibraryProject, trash: boolean) =>
      run(async () => {
        const result = await deleteLibraryProject(store, where, project, trash);
        show(undefined);
        window.location.hash = formatAppRoute({ name: 'library' });
        onComplete(result);
      }),
  };
}
