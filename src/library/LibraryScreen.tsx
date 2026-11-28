/** The local chart library, its search and its row actions. */

import { useId, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import type { ChartMeta } from '../store/types';
import { Button, Notice, TextField } from '../ui';
import { ChartRow } from './ChartRow';
import { DamagedRow } from './DamagedRow';
import { LibraryTopBar } from './LibraryTopBar';
import { countLine, visibleCharts } from './library-list';
import { RenameDialog, RenameDialogStatus } from './RenameDialog';
import { openLibraryChart, useLibraryActions } from './useLibraryActions';
import { useLibraryListing } from './useLibraryCharts';

function BackupNotice() {
  const backupDescription = useId();
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-t-line-strong border-b border-b-line py-3">
      <p className="type-body-strong grow text-ink">
        Stored in this browser. Back up to keep them safe.
      </p>
      <span id={backupDescription} hidden>
        Arrives with backup
      </span>
      <Button isDisabled aria-describedby={backupDescription}>
        Back up all
      </Button>
      <Button variant="ghost" isDisabled aria-describedby={backupDescription}>
        Import projects
      </Button>
    </div>
  );
}

/** Lists charts stored in this browser and lets the author manage them. */
export function LibraryScreen() {
  const { store, unavailableReason } = useChartStore();
  const { charts, failure, refresh } = useLibraryListing(store);
  const actions = useLibraryActions(store, refresh);
  const loadError = failure?.cause;
  return (
    <>
      <LibraryTopBar>
        <div className="ml-auto">
          <Button variant="primary" href="#/new">
            New chart
          </Button>
        </div>
      </LibraryTopBar>
      <main className="mx-auto grid w-full min-w-0 max-w-5xl gap-4 px-4 py-8 wrap-anywhere sm:px-8">
        <h1 className="type-headline text-ink">Charts</h1>
        <BackupNotice />
        {unavailableReason && <Notice tone="danger" title={unavailableReason} />}
        {actions.notice && <Notice title={actions.notice.message} actions={undoButton(actions)} />}
        {actions.problem && <Notice tone="danger" title={actions.problem} />}
        {failure && (
          <Notice
            tone="danger"
            title={`Could not load the chart library. ${loadError instanceof Error ? loadError.message : String(loadError)}`}
            actions={<Button onPress={refresh}>Try again</Button>}
          />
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

function undoButton(actions: LibraryActions) {
  const id = actions.notice?.undoChartId;
  if (!id) return undefined;
  return (
    <Button isDisabled={actions.undoPending} onPress={() => void actions.undo(id)}>
      Undo
    </Button>
  );
}

function ChartList({ charts, actions }: { charts: ChartMeta[]; actions: LibraryActions }) {
  const [search, setSearch] = useState('');
  const visible = visibleCharts(charts, search);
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
              onOpen={() => openLibraryChart(meta.id)}
              onDuplicate={() => void actions.duplicate(meta.id)}
              onRename={() => actions.showRename(meta)}
              onDownload={() => void actions.download(meta)}
              onDelete={() => void actions.remove(meta)}
            />
          ) : (
            <DamagedRow key={meta.id} meta={meta} onDownload={() => void actions.download(meta)} />
          ),
        )}
      </ul>
    </>
  );
}
