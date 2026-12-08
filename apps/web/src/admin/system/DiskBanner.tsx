/** Warns admins when the server reports low space on the data folder's disk. */
import type { AccountsApi } from '../../accounts/api';
import { Notice } from '../../ui';
import { bytesLabel } from './sizes';
import { useSystemStatus } from './use-system-status';

/** Uses the server's warning rule on every admin tab and stays absent on read failure. */
export function DiskBanner({ api }: { api: AccountsApi }) {
  const { status } = useSystemStatus(api);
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
