/** Dialogs and action results kept across changes of place in the library. */
import { downloadBlob } from '../shared/download';
import { Button } from '../ui';
import { RenameDialog, RenameDialogStatus } from './RenameDialog';
import { PurgeDialog } from './SelectionBar';
import type { useBatch } from './useBatch';
import type { useLibraryActions } from './useLibraryActions';

interface Props {
  actions: LibraryActions;
  batch: ReturnType<typeof useBatch>;
}

/** Keeps the latest Undo reachable above a scrolling result list. */
export function LibraryFeedback({ actions, batch }: Props) {
  const message = batch.notice?.message ?? actions.notice?.message;
  return (
    <>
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

      {message && (
        <div className="fixed inset-x-0 bottom-6 z-10 mx-auto flex w-fit max-w-[min(40rem,90vw)] items-center gap-3 border border-line-strong bg-canvas px-3 py-2 text-ink">
          <p
            role="status"
            className="type-body-strong max-h-40 min-w-0 overflow-y-auto wrap-anywhere"
          >
            {message}
            {!batch.notice && actions.notice?.cellDraft && (
              <span className="block whitespace-pre-wrap">{actions.notice.cellDraft}</span>
            )}
          </p>
          {batch.notice
            ? batch.undo && (
                <Button isDisabled={batch.pending} onPress={batch.undo}>
                  Undo
                </Button>
              )
            : noticeActions(actions)}
          <Button
            icon="close"
            variant="ghost"
            aria-label="Dismiss notification"
            onPress={() => (batch.notice ? batch.setNotice(undefined) : actions.dismissNotice())}
          />
        </div>
      )}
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
