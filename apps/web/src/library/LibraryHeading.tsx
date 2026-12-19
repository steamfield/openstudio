/** The active place and the actions that apply to all its charts. */
import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { personName } from '../charts/store-words';
import { Button } from '../ui';
import { ProjectMenu, ProjectNote } from './ProjectMenu';
import type { LibraryPlace } from './query';
import type { useBatch } from './useBatch';
import type { ProjectActions } from './useProjectActions';

interface Props {
  place: LibraryPlace;
  title: string;
  current?: LibraryProject;
  memberId?: string;
  scope: ChartMeta[];
  trash: ChartMeta[];
  examples: ChartMeta[];
  canPurge: boolean;
  batch: ReturnType<typeof useBatch>;
  controls: ProjectActions;
}

function facts(project: LibraryProject, charts: ChartMeta[], memberId?: string) {
  const author =
    !project.createdBy || project.createdBy.id === memberId ? 'you' : personName(project.createdBy);
  const drafts = charts.filter((chart) => chart.status === 'ok' && !chart.pendingData).length;
  const pending = charts.filter((chart) => chart.pendingData).length;
  return [
    `Made by ${author}`,
    drafts && `${drafts} ${drafts === 1 ? 'draft' : 'drafts'}`,
    pending && `${pending} waiting for data`,
    project.archived && 'Archived',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The current project, owner and note, or the heading for a built-in place. */
export function LibraryHeading({
  place,
  title,
  current,
  memberId,
  scope,
  trash,
  examples,
  canPurge,
  batch,
  controls,
}: Props) {
  return (
    <div className="grid shrink-0 gap-1 pb-1">
      <div className="flex min-w-0 items-center gap-2">
        <h1 className="type-headline min-w-0 text-ink wrap-anywhere">{title}</h1>
        {current && (
          <ProjectMenu
            project={current}
            count={scope.length}
            canManage={controls.canManage}
            memberId={memberId}
            onRename={() => controls.show({ kind: 'rename' })}
            onEditNote={() => controls.editNote(current.id)}
            onDownload={controls.onDownload}
            onArchive={(archived) => controls.archive(current, archived)}
            onDelete={() => controls.show({ kind: 'delete' })}
          />
        )}
        {place === 'trash' && trash.length > 0 && canPurge && (
          <div className="ml-auto">
            <Button isDisabled={batch.pending} onPress={() => batch.setConfirmation(trash)}>
              Empty trash
            </Button>
          </div>
        )}
        {place === 'examples' && examples.length > 0 && (
          <div className="ml-auto">
            <Button
              isDisabled={batch.pending}
              onPress={() => void batch.act(examples, { kind: 'delete' })}
            >
              Clear examples
            </Button>
          </div>
        )}
      </div>
      {current && (
        <>
          <ProjectNote
            key={current.id}
            project={current}
            canManage={controls.canManage}
            editing={controls.noteFor === current.id && controls.canManage}
            pending={controls.pending}
            error={controls.noteFor === current.id ? controls.error : ''}
            onEdit={() => controls.editNote(current.id)}
            onCancel={() => controls.editNote(undefined)}
            onSave={(note) => void controls.saveNote(current, note)}
          />
          <p className="type-caption text-muted">{facts(current, scope, memberId)}</p>
        </>
      )}
      {place === 'trash' && trash.length > 0 && (
        <p className="type-body text-muted">
          Deleted charts are kept for 30 days, then removed for good. A restored chart goes back to
          its project.
        </p>
      )}
      {place === 'mine' && (
        <p className="type-body text-muted">
          Charts you started, in any project. Projects are shared with everyone on this server.
        </p>
      )}
    </div>
  );
}
