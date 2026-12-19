/** The local chart library, its search and its row actions. */

import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { ChartMeta } from '@openstudio/library/types';
import { useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import type { RecentLibraryAddition } from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import { downloadBlob } from '../shared/download';
import { Button, Notice, TextField } from '../ui';
import { AboutLink } from './AboutLink';
import { AccountMenu } from './account-menu/AccountMenu';
import { BackupNotice } from './BackupNotice';
import { BackupStrip } from './BackupStrip';
import { ChartRow } from './ChartRow';
import { DamagedRow } from './DamagedRow';
import { FolderProblemsNotice } from './FolderProblemsNotice';
import { LibraryTopBar } from './LibraryTopBar';
import { countLine, namesPeople } from './library-list';
import { queryLibrary } from './query';
import { RecentAdditionNotice } from './RecentAdditionNotice';
import { RenameDialog, RenameDialogStatus } from './RenameDialog';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { collidingTitleIds, distinctTitle } from './title-collisions';
import { openLibraryChart, useLibraryActions } from './useLibraryActions';
import { useLibraryBackup } from './useLibraryBackup';
import { useLibraryCharts } from './useLibraryCharts';
import { useRecentLibraryAddition } from './useRecentLibraryAddition';

/** Lists charts stored in this browser and lets the author manage them. */
export function LibraryScreen() {
  const { store, unavailableReason, migrationProblem, location: storeLocation } = useChartStore();
  const { charts, loadFailed, refresh, indexing, indexFailed } = useLibraryCharts(store);
  const actions = useLibraryActions(store, refresh);
  const backup = useLibraryBackup(store, refresh);
  const recent = useRecentLibraryAddition(store);
  // The filter belongs to one addition, so a later import or a dismissal ends it.
  const [filteredAddition, setFilteredAddition] = useState<RecentLibraryAddition | null>(null);
  const current = new Map(charts?.map((chart) => [chart.id, chart]));
  const added = recent.addition?.ids.flatMap((id) => current.get(id) ?? []) ?? [];
  const filter = added.length && filteredAddition === recent.addition ? recent.addition : null;
  const shortIds = collidingTitleIds(charts?.filter(({ status }) => status === 'ok') ?? []);
  return (
    <>
      <LibraryTopBar>
        <div className="ml-auto flex items-center gap-4">
          <AboutLink />
          <Button variant="primary" href="#/new">
            New chart
          </Button>
          {storeLocation.kind === 'server' && <AccountMenu />}
        </div>
      </LibraryTopBar>
      <main className="mx-auto grid w-full min-w-0 max-w-5xl gap-4 px-4 py-8 wrap-anywhere sm:px-8">
        <h1 className="type-headline text-ink">Charts</h1>
        <BackupStrip
          onBackupAll={() => void backup.backupAll()}
          onImportFiles={(files) => void backup.importFiles(files)}
          isBackingUp={backup.isBackingUp}
          isImporting={backup.isImporting}
        />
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
            isFiltered={filter !== null}
            onFilterChange={(isFiltered) =>
              setFilteredAddition(isFiltered ? recent.addition : null)
            }
            onDismiss={recent.dismiss}
          />
        )}
        {actions.copiedLink && <Notice title={actions.copiedLink} />}
        {actions.notice && (
          <Notice title={actions.notice.message} actions={noticeActions(actions)} />
        )}
        {actions.problem && !loadFailed && <Notice tone="danger" title={actions.problem} />}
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
            {libraryFailureDetail(loadFailed.cause, storeLocation)}
          </Notice>
        )}
        {charts && (
          <ChartList
            charts={charts}
            actions={actions}
            shortIds={shortIds}
            recent={recent.addition}
            filter={filter}
          />
        )}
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
      </main>
    </>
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

interface ChartListProps {
  charts: ChartMeta[];
  actions: LibraryActions;
  shortIds: ReadonlyMap<string, string>;
  recent: RecentLibraryAddition | null;
  /** The addition whose charts are the only ones listed, or null to list every match. */
  filter: RecentLibraryAddition | null;
}

function ChartList({ charts, actions, shortIds, recent, filter }: ChartListProps) {
  const [search, setSearch] = useState('');
  const matching = queryLibrary(charts, [], { place: 'all', search, now: Date.now() });
  const visible = filter ? matching.filter(({ chart }) => filter.ids.includes(chart.id)) : matching;
  const attributed = namesPeople(charts);
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full max-w-80 sm:w-80">
          <TextField
            label="Search charts"
            placeholder="Search titles, notes, sources and columns"
            value={search}
            onChange={setSearch}
          />
        </div>
        <p className="type-caption ml-auto text-muted">
          {charts.length && visible.length === 0
            ? 'No matching charts'
            : countLine(visible.map((row) => row.chart))}
        </p>
      </div>
      <ul aria-label="Charts" className="border-t border-line-strong">
        {visible.map(({ chart: meta, match }) =>
          meta.status === 'ok' ? (
            <ChartRow
              match={match}
              key={meta.id}
              meta={meta}
              attributed={attributed}
              shortId={shortIds.get(meta.id)}
              recent={recent?.ids.includes(meta.id) ? recent.kind : undefined}
              onOpen={() => openLibraryChart(meta)}
              onDuplicate={() => void actions.duplicate(meta.id)}
              onRename={() => void actions.showRename(meta)}
              onCopyLink={() =>
                void actions.copyLink(meta, distinctTitle(meta.title, shortIds.get(meta.id)))
              }
              onDownload={() => void actions.download(meta)}
              onDelete={() => void actions.remove(meta)}
            />
          ) : (
            <DamagedRow
              key={meta.id}
              meta={meta}
              attributed={attributed}
              onDownload={() => void actions.download(meta)}
            />
          ),
        )}
      </ul>
    </>
  );
}
