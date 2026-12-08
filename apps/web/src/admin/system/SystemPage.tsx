/** Composes operational facts and backup controls for the server admin. */
import type { AccountsApi } from '../../accounts/api';
import { Notice, Working } from '../../ui';
import { AddressSection } from './AddressSection';
import { BackupsSection } from './BackupsSection';
import { HealthSection } from './HealthSection';
import { StorageSection } from './StorageSection';
import { SystemSection } from './SystemSection';
import { useSystemStatus } from './use-system-status';

/** Reads status on mount and replaces all sections with a readable failure on refusal. */
export function SystemPage({ api }: { api: AccountsApi }) {
  const { status, reload } = useSystemStatus(api);
  if (status.kind === 'loading') return <Working label="Reading the server's status" />;
  if (status.kind === 'failed') return <Notice tone="danger" title={status.message} />;
  const value = status.value;
  return (
    <div className="min-w-0">
      <SystemSection title="Version">
        <p className="type-data text-ink">{value.version}</p>
      </SystemSection>
      <AddressSection url={value.url} />
      <StorageSection storage={value.storage} />
      <BackupsSection api={api} backups={value.backups} reload={reload} />
      <HealthSection status={value} />
    </div>
  );
}
