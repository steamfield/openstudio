/** The local chart library, its search and its row actions. */

import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { ChartMeta } from '@openstudio/library/types';
import { useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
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
import { countLine, namesPeople, visibleCharts } from './library-list';
import { RenameDialog, RenameDialogStatus } from './RenameDialog';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { openLibraryChart, useLibraryActions } from './useLibraryActions';
import { useLibraryBackup } from './useLibraryBackup';
import { useLibraryCharts } from './useLibraryCharts';

/** Lists charts stored in this browser and lets the author manage them. */
export function LibraryScreen() {
  const { store, unavailableReason, migrationProblem, location: storeLocation } = useChartStore();
  const { charts, loadFailed, refresh } = useLibraryCharts(store);
  const actions = useLibraryActions(store, refresh);
  const backup = useLibraryBackup(store, refresh);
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
        {charts && <ChartList charts={charts} actions={actions} />}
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

function ChartList({ charts, actions }: { charts: ChartMeta[]; actions: LibraryActions }) {
  const [search, setSearch] = useState('');
  const visible = visibleCharts(charts, search);
  const attributed = namesPeople(charts);
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full max-w-80 sm:w-80">
          <TextField
            label="Search by title"
            placeholder="Search by title"
            value={search}
            onChange={setSearch}
          />
        </div>
        <p className="type-caption ml-auto text-muted">
          {charts.length && visible.length === 0 ? 'No matching charts' : countLine(visible)}
        </p>
      </div>
      <ul aria-label="Charts" className="border-t border-line-strong">
        {visible.map((meta) =>
          meta.status === 'ok' ? (
            <ChartRow
              key={meta.id}
              meta={meta}
              attributed={attributed}
              onOpen={() => openLibraryChart(meta.id)}
              onDuplicate={() => void actions.duplicate(meta.id)}
              onRename={() => actions.showRename(meta)}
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
