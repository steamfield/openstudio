/** Takes a server snapshot and reports its destination and latest result. */
import { SignedOutError } from '@openstudio/library/errors';
import { useState } from 'react';
import type { AccountsApi, Backup, SystemStatus } from '../../accounts/api';
import { Button, CodeBlock, Notice, Working } from '../../ui';
import { adminFailure } from '../admin-failure';
import { SystemSection } from './SystemSection';
import { bytesLabel, pastLabel } from './sizes';

/** Disables duplicate submissions and refreshes status after a completed snapshot.
 * @throws RangeError when the server's backup timestamp cannot be formatted as a date.
 */
export function BackupsSection({
  api,
  backups,
  reload,
}: {
  api: AccountsApi;
  backups: SystemStatus['backups'];
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState<Backup>();
  const last =
    saved && (!backups.last || saved.createdAt > backups.last.createdAt) ? saved : backups.last;
  async function backUp() {
    setBusy(true);
    setProblem(undefined);
    try {
      setSaved(await api.takeBackup());
    } catch (cause) {
      setProblem(adminFailure(cause));
      setBusy(false);
      return;
    }
    try {
      await reload();
    } catch (cause) {
      adminFailure(cause);
      setProblem(
        cause instanceof SignedOutError
          ? 'Backup saved. Sign in again to refresh this page.'
          : 'Backup saved. The page could not refresh.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SystemSection
      title="Backups"
      help="A snapshot of the database, charts, themes and settings. Restore one into an empty data folder with openstudio restore."
    >
      <div className="grid grid-cols-[auto_1fr] items-start gap-3">
        <Button variant="primary" isDisabled={busy} onPress={backUp}>
          Back up now
        </Button>
        {busy ? (
          <div className="min-w-0">
            <Working label="Backing up. Saves wait until the copy is done, about a minute." />
          </div>
        ) : (
          <p className="type-caption text-muted">
            {last
              ? `Last backup ${pastLabel(last.createdAt, Date.now())}, ${bytesLabel(last.bytes)}`
              : 'No backups yet.'}
          </p>
        )}
      </div>
      {problem && <Notice tone="danger" title={problem} />}
      <p className="type-caption text-muted">
        Snapshots go to <span className="font-mono">{backups.directory}</span>. Set
        OPENSTUDIO_BACKUP_DIR to keep them on a second volume.
      </p>
      <CodeBlock title="From the command line on the host" code={backups.command} />
    </SystemSection>
  );
}
