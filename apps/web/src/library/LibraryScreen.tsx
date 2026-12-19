/** The chart library and project workspace. One store feeds the rail, list and actions. */
import { StoreFolderChangedError } from '@openstudio/library/errors';
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useEffect, useState } from 'react';
import { useAccount } from '../accounts/use-account';
import { formatAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import type { RecentLibraryAddition } from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import { personName } from '../charts/store-words';
import { downloadBlob } from '../shared/download';
import { Button, Notice } from '../ui';
import { AboutLink } from './AboutLink';
import { AccountMenu } from './account-menu/AccountMenu';
import { BackupNotice } from './BackupNotice';
import { BackupStrip } from './BackupStrip';
import { ChartList } from './ChartList';
import { FirstRun } from './FirstRun';
import { FolderProblemsNotice } from './FolderProblemsNotice';
import { LibraryRail, placeHref } from './LibraryRail';
import { LibraryTopBar } from './LibraryTopBar';
import { FindChart } from './QuickSwitcher';
import type { LibraryPlace } from './query';
import { RecentAdditionNotice } from './RecentAdditionNotice';
import { RenameDialog, RenameDialogStatus } from './RenameDialog';
import { PurgeDialog } from './SelectionBar';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { collidingTitleIds } from './title-collisions';
import { useBatch } from './useBatch';
import { useLibraryActions } from './useLibraryActions';
import { useLibraryBackup } from './useLibraryBackup';
import { useLibraryCharts } from './useLibraryCharts';
import { useProjectActions } from './useProjectActions';
import { useRecentLibraryAddition } from './useRecentLibraryAddition';

function pageTitle(place: LibraryPlace, project?: LibraryProject) {
  if (typeof place === 'object') return project?.name ?? 'Project';
  return { all: 'All charts', mine: 'Created by me', trash: 'Trash', examples: 'Examples' }[place];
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

/** Lists the selected place while keeping undo and failure notices across project changes. */
export function LibraryScreen({ place = 'all' }: { place?: LibraryPlace }) {
  const { store, unavailableReason, migrationProblem, location: where } = useChartStore();
  const account = useAccount();
  const me = account.status === 'ready' ? account.me : undefined;
  const { charts, projects, loadFailed, projectFailed, refresh, indexing, indexFailed } =
    useLibraryCharts(store);
  const actions = useLibraryActions(store, refresh);
  const backup = useLibraryBackup(store, refresh);
  const recent = useRecentLibraryAddition(store);
  const batch = useBatch(() => {
    if (actions.notice?.undoChartId) actions.clearUndo(actions.notice.undoChartId);
  });
  const { show } = batch;
  useEffect(() => {
    if (actions.notice?.undoChartId) show(undefined);
  }, [actions.notice, show]);
  const [filtered, setFiltered] = useState<RecentLibraryAddition | null>(null);
  const [dragged, drag] = useState<ChartMeta[]>([]);
  const [crossSearch, setCrossSearch] = useState('');
  useEffect(() => {
    if (place === 'all') setCrossSearch('');
  }, [place]);
  const all = charts ?? [];
  const live = all.filter((c) => c.deletedAt === undefined);
  const trash = all.filter((c) => c.deletedAt !== undefined);
  const first =
    charts && place === 'all' && !projectFailed && !live.some((c) => c.projectId !== EXAMPLES_ID);
  const current =
    typeof place === 'object' ? projects.find((p) => p.id === place.projectId) : undefined;
  const title = pageTitle(place, current);
  const scope = live.filter((c) => current && c.projectId === current.id);
  const canPurge = where.kind !== 'server' || me?.role === 'admin';
  const controls = useProjectActions({
    charts: all,
    projects,
    current,
    canManage: canPurge || Boolean(me && me.id === current?.createdBy?.id),
    onDownload: () => void backup.downloadCharts(scope, current?.name, current?.id),
    onComplete: batch.setNotice,
  });
  const shortIds = collidingTitleIds(live.filter((c) => c.status === 'ok'));
  const byId = new Map(live.map((c) => [c.id, c]));
  const added = recent.addition?.ids.flatMap((id) => byId.get(id) ?? []) ?? [];
  const onlyRecent = Boolean(added.length && filtered && filtered === recent.addition);
  const missing = typeof place === 'object' && charts && !current;
  const examples = live.filter((c) => c.projectId === EXAMPLES_ID);
  const ready = charts && !loadFailed;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <LibraryTopBar>
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <AboutLink />
          {!first && <FindChart />}
          {!first && (
            <Button
              variant="primary"
              href={formatAppRoute({
                name: 'new',
                projectId: current?.archived ? undefined : current?.id,
              })}
            >
              New chart
            </Button>
          )}
          {where.kind === 'server' && <AccountMenu />}
        </div>
      </LibraryTopBar>
      <div className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)] max-lg:grid-cols-[196px_minmax(0,1fr)]">
        <LibraryRail
          charts={all}
          projects={projects}
          place={place}
          memberId={me?.id}
          onCreate={controls.create}
          dragged={dragged}
          onDrop={(id) => {
            void batch.act(dragged, { kind: 'move', projectId: id });
            drag([]);
          }}
          footer={
            <BackupStrip
              onBackupAll={() => void backup.backupAll()}
              onImportFiles={(files) => void backup.importFiles(files)}
              isBackingUp={backup.isBackingUp}
              isImporting={backup.isImporting}
            />
          }
        />
        <main className="flex min-h-0 min-w-0 flex-col gap-4 overflow-auto px-5 pt-6 pb-3 xl:px-8">
          {charts && <FolderProblemsNotice />}
          {unavailableReason && <StorageUnavailableNotice reason={unavailableReason} />}
          {migrationProblem && (
            <Notice
              tone="warning"
              isLive={false}
              title="Your earlier draft could not be moved into the library"
            >
              It is still saved. Reload to try again.
            </Notice>
          )}
          {backup.feedback && <BackupNotice feedback={backup.feedback} />}
          {added.length > 0 && recent.addition && (
            <RecentAdditionNotice
              addition={recent.addition}
              charts={added}
              shortIds={shortIds}
              isFiltered={onlyRecent}
              onFilterChange={(value) => setFiltered(value ? recent.addition : null)}
              onDismiss={recent.dismiss}
            />
          )}
          {actions.copiedLink && <Notice title={actions.copiedLink} />}
          {actions.problem && !loadFailed && <Notice tone="danger" title={actions.problem} />}
          {(loadFailed || projectFailed) && <h1 className="type-headline">{title}</h1>}
          {loadFailed && (
            <Notice
              tone="danger"
              title="Could not load your charts"
              actions={
                loadFailed.cause instanceof StoreFolderChangedError ? undefined : (
                  <Button onPress={refresh}>Try again</Button>
                )
              }
            >
              {libraryFailureDetail(loadFailed.cause, where)}
            </Notice>
          )}
          {ready && projectFailed && (
            <Notice
              tone="danger"
              title="Could not load your projects"
              actions={<Button onPress={refresh}>Try again</Button>}
            >
              Your charts are still saved. Reload the project list to see their filing.
            </Notice>
          )}
          {ready &&
            !projectFailed &&
            (first ? (
              <FirstRun />
            ) : missing ? (
              <Notice
                title="This project no longer exists."
                actions={<Button href="#/">All charts</Button>}
              />
            ) : (
              <>
                <div className="grid shrink-0 gap-1 pb-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <h1 className="type-headline min-w-0 text-ink wrap-anywhere">{title}</h1>
                    {current && controls.menu}
                    {place === 'trash' && trash.length > 0 && canPurge && (
                      <div className="ml-auto">
                        <Button onPress={() => batch.setConfirmation(trash)}>Empty trash</Button>
                      </div>
                    )}
                    {place === 'examples' && examples.length > 0 && (
                      <div className="ml-auto">
                        <Button onPress={() => void batch.act(examples, { kind: 'delete' })}>
                          Clear examples
                        </Button>
                      </div>
                    )}
                  </div>
                  {current && (
                    <>
                      {controls.note}
                      <p className="type-caption text-muted">{facts(current, scope, me?.id)}</p>
                    </>
                  )}
                  {place === 'trash' && trash.length > 0 && (
                    <p className="type-body text-muted">
                      Deleted charts are kept for 30 days, then removed for good. A restored chart
                      goes back to its project.
                    </p>
                  )}
                  {place === 'mine' && (
                    <p className="type-body text-muted">
                      Charts you started, in any project. Projects are shared with everyone on this
                      server.
                    </p>
                  )}
                </div>
                <ChartList
                  key={placeHref(place)}
                  place={place}
                  charts={all}
                  projects={projects}
                  current={current}
                  title={title}
                  memberId={me?.id}
                  actions={actions}
                  batch={batch}
                  controls={controls}
                  shortIds={shortIds}
                  recent={recent.addition}
                  onlyRecent={onlyRecent}
                  clearRecent={() => setFiltered(null)}
                  canPurge={canPurge}
                  drag={drag}
                  download={(rows) => void backup.downloadCharts(rows)}
                  initialSearch={place === 'all' ? crossSearch : ''}
                  onEverywhere={(q) => {
                    setCrossSearch(q);
                    location.hash = '#/';
                  }}
                />
              </>
            ))}
          {indexing && (
            <p className="type-caption text-muted">
              Reading older charts so search can cover their notes and columns: {indexing.done} of{' '}
              {indexing.total} done. Titles are already searchable.
            </p>
          )}
          {indexFailed && (
            <p className="type-caption text-warning">
              Some older charts are searchable by title only. Reload to try again.
            </p>
          )}
          {actions.renaming && (
            <RenameDialogStatus.Provider value={actions.renameStatus}>
              <RenameDialog
                title={actions.renaming.title}
                isOpen
                onRename={actions.rename}
                onClose={actions.closeRename}
              />
            </RenameDialogStatus.Provider>
          )}
          {controls.dialogs}
          {batch.confirmation && (
            <PurgeDialog
              charts={batch.confirmation}
              onClose={() => batch.setConfirmation(undefined)}
              onConfirm={() => {
                if (batch.confirmation) void batch.act(batch.confirmation, { kind: 'purge' });
                batch.setConfirmation(undefined);
              }}
            />
          )}
          {(batch.notice || actions.notice) && (
            <div className="fixed inset-x-0 bottom-6 z-10 mx-auto w-fit max-w-160 border-x border-line-strong bg-canvas">
              {batch.notice ? (
                <Notice
                  title={batch.notice.message}
                  onDismiss={() => batch.setNotice(undefined)}
                  actions={
                    batch.undo && (
                      <Button isDisabled={batch.pending} onPress={batch.undo}>
                        Undo
                      </Button>
                    )
                  }
                />
              ) : (
                actions.notice && (
                  <Notice title={actions.notice.message} actions={noticeActions(actions)} />
                )
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
type LibraryActions = ReturnType<typeof useLibraryActions>;

function noticeActions(actions: LibraryActions) {
  const { undoChartId, download } = actions.notice ?? {};
  if (!undoChartId && !download) return undefined;
  return (
    <>
      {undoChartId && (
        <Button isDisabled={actions.undoPending} onPress={() => void actions.undo(undoChartId)}>
          Undo
        </Button>
      )}
      {download && (
        <Button
          onPress={() =>
            downloadBlob(new Blob([download.contents], { type: 'application/json' }), download.name)
          }
        >
          Download project
        </Button>
      )}
    </>
  );
}
