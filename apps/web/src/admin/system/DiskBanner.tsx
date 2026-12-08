/** Warns admins when the server reports low space on the data folder's disk. */
import { Notice } from '../../ui';
import { bytesLabel } from './sizes';
import type { SystemStatusState } from './use-system-status';

/** Uses the last successful server warning on every admin tab. */
export function DiskBanner({ status }: { status: SystemStatusState }) {
  if (status.kind !== 'ready') return null;
  const { storage, backups } = status.value;
  const { disk } = storage;
  if (storage.warning !== 'low' || !disk) return null;
  const percent = Math.round(((disk.totalBytes - disk.freeBytes) / disk.totalBytes) * 100);
  return (
    <div className="min-w-0 break-words">
      <Notice tone="warning" title={`The data folder's disk is ${percent}% full`}>
        {bytesLabel(disk.freeBytes)} free on the disk holding {storage.folder}. Saves stop when it
        is full. Delete old snapshots in {backups.directory}, or move backups to a second volume
        with OPENSTUDIO_BACKUP_DIR. Only admins see this.
      </Notice>
    </div>
  );
}
