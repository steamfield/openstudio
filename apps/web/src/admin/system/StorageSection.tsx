/** Shows folder size and the capacity of its containing disk. */
import type { SystemStatus } from '../../accounts/api';
import { Meter } from '../../ui';
import { SystemSection } from './SystemSection';
import { bytesLabel } from './sizes';

/** Uses the disk capacity only when the server can read it. */
export function StorageSection({ storage }: { storage: SystemStatus['storage'] }) {
  const { disk } = storage;
  return (
    <SystemSection
      title="Storage"
      help="The data folder holds charts, themes, the database and, unless OPENSTUDIO_BACKUP_DIR is set, backups."
    >
      {disk ? (
        <>
          <p className="type-body-strong text-ink">
            {bytesLabel(disk.totalBytes - disk.freeBytes)} used of {bytesLabel(disk.totalBytes)} on
            the disk holding {storage.folder}
          </p>
          <p className="type-caption text-muted">{bytesLabel(disk.freeBytes)} free</p>
          <Meter
            label="Disk used"
            value={Math.round(((disk.totalBytes - disk.freeBytes) / disk.totalBytes) * 100)}
          />
        </>
      ) : (
        <p>Disk space can't be read on this system.</p>
      )}
      <p className="type-caption text-muted">
        The data folder holds {bytesLabel(storage.usedBytes)}, not counting backups.
      </p>
    </SystemSection>
  );
}
