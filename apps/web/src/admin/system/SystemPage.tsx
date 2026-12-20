/** Composes operational facts and backup controls for the server admin. */
import type { AccountsApi } from '../../accounts/api';
import { Loading, Notice, useLoadingTransition } from '../../ui';
import { AddressSection } from './AddressSection';
import { BackupsSection } from './BackupsSection';
import { HealthSection } from './HealthSection';
import { PublishingSection } from './PublishingSection';
import { StorageSection } from './StorageSection';
import { SystemSection } from './SystemSection';
import type { useSystemStatus } from './use-system-status';

/** Displays shared status, with a page notice when the initial request fails. */
export function SystemPage({
  api,
  status,
  reload,
}: { api: AccountsApi } & ReturnType<typeof useSystemStatus>) {
  const loading = useLoadingTransition(status.kind === 'loading');
  if (status.kind === 'loading' || loading.visible)
    return (
      <Loading
        className="pt-6"
        layout="settings"
        transition={loading.props}
        label="Reading the server's status"
      />
    );
  if (status.kind === 'failed') return <Notice tone="danger" title={status.message} />;
  const value = status.value;
  return (
    <div className="min-w-0">
      <SystemSection title="Version">
        <p className="type-data text-ink">{value.version}</p>
      </SystemSection>
      <AddressSection url={value.url} />
      <StorageSection storage={value.storage} />
      <PublishingSection api={api} />
      <BackupsSection api={api} backups={value.backups} reload={reload} />
      <HealthSection status={value} />
    </div>
  );
}
