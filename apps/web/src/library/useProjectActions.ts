/** Connect project controls to the workspace's shared selection and undo notice. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { createElement, useRef, useState } from 'react';
import { useAccount } from '../accounts/use-account';
import { formatAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { actOnCharts, type BatchResult } from '../charts/bulk-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import {
  createLibraryProject,
  deleteLibraryProject,
  updateLibraryProject,
} from '../charts/project-actions';
import { ChooseCharts } from './ChooseCharts';
import { type MoveChoice, MovePicker } from './MovePicker';
import { DeleteProjectDialog } from './ProjectDialogs';
import { ProjectForm, type ProjectFormValues } from './ProjectForm';
import { ProjectMenu, ProjectNote } from './ProjectMenu';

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
export function useProjectActions(options: ProjectControls): ProjectActions {
  const { charts, projects, current, canManage, onComplete } = options;
  const { store, location: where } = useChartStore();
  const account = useAccount();
  const memberId = account.status === 'ready' ? account.me.id : undefined;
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
    else moveInto(selected, choice.kind === 'none' ? null : choice.projectId);
  };

  let dialogs: ProjectActions['dialogs'] = null;
  const close = () => show(undefined);
  const common = { pending, error, onClose: close };
  if (open?.kind === 'create')
    dialogs = createElement(ProjectForm, {
      ...common,
      projects,
      initialName: open.name,
      moving: open.charts?.length,
      onEdit: () => setError(''),
      onSubmit: (values) => void create(values, open.charts),
    });
  else if (open?.kind === 'move')
    dialogs = createElement(MovePicker, {
      ...common,
      charts: open.charts,
      projects,
      counts,
      onChoose: (choice) => choose(open.charts, choice),
    });
  else if (current && open?.kind === 'rename')
    dialogs = createElement(ProjectForm, {
      ...common,
      project: current,
      projects,
      onEdit: () => setError(''),
      onSubmit: ({ name }) =>
        void run(async () => {
          await updateLibraryProject(store, where, current.id, { name });
          show(undefined);
        }),
    });
  else if (current && open?.kind === 'delete')
    dialogs = createElement(DeleteProjectDialog, {
      ...common,
      project: current,
      charts: members,
      memberId,
      onDelete: (trash) =>
        void run(async () => {
          const result = await deleteLibraryProject(store, where, current, trash);
          show(undefined);
          window.location.hash = formatAppRoute({ name: 'library' });
          onComplete(result);
        }),
    });
  else if (current && open?.kind === 'choose')
    dialogs = createElement(ChooseCharts, {
      ...common,
      project: current,
      charts,
      projects,
      onMove: (selected) => void moveInto(selected, current.id),
    });

  return {
    create: () => show({ kind: 'create' }),
    move: (selected) => {
      if (selected.length) show({ kind: 'move', charts: selected });
    },
    moveHere: () => {
      if (current && !current.archived) show({ kind: 'choose' });
    },
    menu:
      current &&
      createElement(ProjectMenu, {
        project: current,
        count: members.length,
        canManage,
        memberId,
        onRename: () => show({ kind: 'rename' }),
        onEditNote: () => {
          setError('');
          setNoteFor(current.id);
        },
        onDownload: options.onDownload,
        onArchive: (archived) => archive(current, archived),
        onDelete: () => show({ kind: 'delete' }),
      }),
    note:
      current &&
      createElement(ProjectNote, {
        key: current.id,
        project: current,
        canManage,
        editing: noteFor === current.id && canManage,
        pending,
        error: noteFor === current.id ? error : '',
        onEdit: () => {
          setError('');
          setNoteFor(current.id);
        },
        onCancel: () => setNoteFor(undefined),
        onSave: (note) =>
          void run(async () => {
            if (note !== current.note)
              await updateLibraryProject(store, where, current.id, { note });
            setNoteFor(undefined);
          }),
      }),
    dialogs,
  };
}
