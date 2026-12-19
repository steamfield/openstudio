/** Commands for the matched selection, with irreversible actions scoped to the confirmation. */
import type { ChartMeta } from '@openstudio/library/types';
import { Button, Dialog } from '../ui';

interface SelectionProps {
  selected: ChartMeta[];
  trash: boolean;
  busy: boolean;
  onClear: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onDownload: () => void;
  onMove: () => void;
  onPurge?: () => void;
}

/** Replaces the filters until this selection is cleared. */
export function SelectionBar({
  selected,
  trash,
  busy,
  onClear,
  onDelete,
  onRestore,
  onDownload,
  onMove,
  onPurge,
}: SelectionProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line-strong pb-2.5">
      <span className="type-body-strong mr-2 text-ink tabular-nums" aria-live="polite">
        {selected.length} selected
      </span>
      {trash ? (
        <Button isDisabled={busy} onPress={onRestore}>
          Restore
        </Button>
      ) : (
        <Button isDisabled={busy} onPress={onMove}>
          Move to project
        </Button>
      )}
      <Button isDisabled={busy} onPress={onDownload}>
        Download
      </Button>
      {trash ? (
        onPurge && (
          <Button isDisabled={busy} onPress={onPurge}>
            Delete now
          </Button>
        )
      ) : (
        <Button isDisabled={busy} onPress={onDelete}>
          Delete
        </Button>
      )}
      <div className="ml-auto">
        <Button variant="ghost" isDisabled={busy} onPress={onClear}>
          Clear
        </Button>
      </div>
    </div>
  );
}

/** A fixed snapshot, so charts deleted in another tab never enter an active confirmation. */
export function PurgeDialog({
  charts,
  onClose,
  onConfirm,
}: {
  charts: readonly ChartMeta[];
  onClose: () => void;
  onConfirm: () => void;
}) {
  const noun = charts.length === 1 ? '1 chart' : `${charts.length} charts`;
  return (
    <Dialog
      isOpen
      title="Remove charts for good?"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onPress={onConfirm}>
            Remove {noun}
          </Button>
        </>
      }
    >
      <p>{noun} will be removed for good. This cannot be undone.</p>
    </Dialog>
  );
}
