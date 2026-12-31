/** The chart library and project workspace. One store feeds the rail, list and actions. */
import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { ChartMeta } from '@openstudio/library/types';
import { useEffect, useState } from 'react';
import { useAccount, useAccountsApi } from '../accounts/use-account';
import { CellDraftNotices } from '../app/CellDrafts';
import { useOpeningStep } from '../app/Opening';
import { formatAppRoute } from '../app/routes';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import type { RecentLibraryAddition } from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import { demoEnabled } from '../store/demo-mode';
import { Button, DialogPresence, Notice, useLoadingTransition } from '../ui';
import { AboutLink } from './AboutLink';
import { AccountMenu } from './account-menu/AccountMenu';
import { BackupNotice } from './BackupNotice';
import { BackupStrip } from './BackupStrip';
import { ChartList } from './ChartList';
import { BrowserCharts } from './demo/BrowserCharts';
import { FirstRun } from './FirstRun';
import { FolderProblemsNotice } from './FolderProblemsNotice';
import { FolderSettingsNotice } from './FolderSettingsNotice';
import { LibraryFeedback } from './LibraryFeedback';
import { LibraryHeading } from './LibraryHeading';
import { LibraryLoading } from './LibraryLoading';
import { LibraryRail, placeHref } from './LibraryRail';
import { LibraryTopBar } from './LibraryTopBar';
import { libraryPlace } from './library-place';
import { ProjectDialogs } from './ProjectDialogs';
import { guardedDeletes } from './publication/guarded-deletes';
import { PublicationProvider } from './publication/PublicationContext';
import { PublicationNotices } from './publication/PublicationNotices';
import { useDeleteGuard } from './publication/useDeleteGuard';
import { FindChart } from './QuickSwitcher';
import type { LibraryPlace } from './query';
import { RecentAdditionNotice } from './RecentAdditionNotice';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { collidingTitleIds } from './title-collisions';
import { useBatch } from './useBatch';
import { useLibraryActions } from './useLibraryActions';
import { useLibraryBackup } from './useLibraryBackup';
import { useLibraryCharts } from './useLibraryCharts';
import { useProjectActions } from './useProjectActions';
import { useRecentLibraryAddition } from './useRecentLibraryAddition';

/** Lists the selected place while keeping undo and failure notices across project changes. */
export function LibraryScreen({ place = 'all' }: { place?: LibraryPlace }) {
  const { store, unavailableReason, migrationProblem, location: where } = useChartStore();
  const account = useAccount();
  const me = account.status === 'ready' ? account.me : undefined;
  const { themes } = useThemeStore();
  const demo = demoEnabled();
  const {
    charts,
    projects,
    loadFailed,
    projectFailed,
    refresh,
    refreshing,
    indexing,
    indexFailed,
  } = useLibraryCharts(store);
  const api = useAccountsApi();
  const guard = useDeleteGuard(api);
  const rowActions = useLibraryActions(store, refresh);
  const backup = useLibraryBackup(store, refresh);
  const recent = useRecentLibraryAddition(store);
  const pendingBatch = useBatch(() => {
    if (rowActions.notice?.undoChartId) rowActions.clearUndo(rowActions.notice.undoChartId);
  });
  const { show } = pendingBatch;
  useEffect(() => {
    if (rowActions.notice?.undoChartId) show(undefined);
  }, [rowActions.notice, show]);
  const [filtered, setFiltered] = useState<RecentLibraryAddition | null>(null);
  const [dragged, drag] = useState<ChartMeta[]>([]);
  const [crossSearch, setCrossSearch] = useState('');
  useEffect(() => {
    if (place === 'all') setCrossSearch('');
  }, [place]);
  const {
    all,
    live,
    trash,
    examples,
    first: empty,
    current,
    title,
    scope,
    canPurge,
    canManage,
  } = libraryPlace(place, charts, projects, where.kind === 'server', me);
  const first = empty && !projectFailed;
  // The unfiltered lists, so Trash, Examples and archived projects count. A failed or unfinished
  // read counts too, since the library may hold what the ZIP would copy.
  const inventoryKnown = !refreshing && charts !== null && !loadFailed && !projectFailed;
  const mayHoldCopies = !inventoryKnown || charts.length > 0 || projects.length > 0;
  const projectControls = useProjectActions({
    charts: all,
    projects,
    current,
    memberId: me?.id,
    canManage,
    onDownload: () => void backup.downloadCharts(scope, current?.name, current?.id),
    onComplete: pendingBatch.setNotice,
  });
  const { actions, batch, controls } = guardedDeletes(guard.guard, all, {
    actions: rowActions,
    batch: pendingBatch,
    controls: projectControls,
  });
  const shortIds = collidingTitleIds(live.filter((c) => c.status === 'ok'));
  const byId = new Map(live.map((c) => [c.id, c]));
  const added = recent.addition?.ids.flatMap((id) => byId.get(id) ?? []) ?? [];
  const onlyRecent = Boolean(added.length && filtered && filtered === recent.addition);
  const missing = typeof place === 'object' && charts && !current;
  const waitingForMember = where.kind === 'server' && account.status === 'loading';
  const loading = !loadFailed && !projectFailed && (!charts || waitingForMember);
  const workspace = useOpeningStep(loading);
  const opening = useLoadingTransition(loading && !workspace);
  const ready = charts && !loadFailed && !loading && !opening.visible;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <LibraryTopBar>
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <AboutLink />
          <FindChart />
          {!first && !(typeof place === 'object' && !charts) && (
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
          {demo && where.kind === 'browser' && <Button href="/sign-in">Sign in</Button>}
          {where.kind === 'server' && <AccountMenu account={account} />}
        </div>
      </LibraryTopBar>
      <div className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)] max-lg:grid-cols-[196px_minmax(0,1fr)]">
        <LibraryRail
          state={loadFailed || projectFailed ? 'unavailable' : charts ? 'ready' : 'loading'}
          waitingForMember={waitingForMember}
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
              confirmsCopies={mayHoldCopies}
              isBackingUp={backup.isBackingUp}
              isImporting={backup.isImporting}
            />
          }
        />
        <PublicationProvider api={api} charts={charts}>
          <main className="flex min-h-0 min-w-0 flex-col gap-4 overflow-auto px-5 pt-6 pb-3 xl:px-8">
            {opening.visible && (
              <div {...opening.props} className="loading-transition overflow-hidden">
                <LibraryLoading place={place} />
              </div>
            )}
            <CellDraftNotices />
            <FolderSettingsNotice />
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
            {!opening.visible && (loadFailed || projectFailed) && (
              <h1 className="type-headline">{title}</h1>
            )}
            {!opening.visible && loadFailed && (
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
                <div key={placeHref(place)} className="fade-in flex min-h-0 flex-1 flex-col gap-4">
                  <LibraryHeading
                    place={place}
                    current={current}
                    title={title}
                    scope={scope}
                    memberId={me?.id}
                    trash={trash}
                    examples={examples}
                    canPurge={canPurge}
                    batch={batch}
                    controls={controls}
                  />
                  <ChartList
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
                </div>
              ))}
            {ready && demo && where.kind === 'server' && me && (
              <BrowserCharts
                destination={{ side: { charts: store, themes }, location: where, memberId: me.id }}
              />
            )}
            {indexing && (
              <p className="type-caption text-muted">
                Updating previews and search for older charts. {indexing.done} of {indexing.total}{' '}
                done.
              </p>
            )}
            {indexFailed && (
              <p className="type-caption text-warning">
                Some previews or search results may be incomplete. Reload to try again.
              </p>
            )}
            <DialogPresence>
              {controls.open && <ProjectDialogs controls={controls} />}
            </DialogPresence>
            <LibraryFeedback actions={actions} batch={batch} />
            {api && (
              <PublicationNotices
                api={api}
                viewer={me ? { id: me.id, role: me.role } : null}
                guard={guard}
              />
            )}
          </main>
        </PublicationProvider>
      </div>
    </div>
  );
}
