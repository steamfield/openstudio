/** Renders the server admin shell and its Members, Published, Sign-in, Assistant and System destinations. */
import { useEffect } from 'react';
import { useAccount, useAccountsApi } from '../accounts/use-account';
import { ADMIN_TAB_LABELS, ADMIN_TABS, type AdminTab, formatAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { AccountMenu } from '../library/account-menu/AccountMenu';
import { LibraryTopBar } from '../library/LibraryTopBar';
import { Tab, TabList, TabPanel, Tabs } from '../ui';
import { AssistantPage } from './assistant/AssistantPage';
import { MembersPage } from './MembersPage';
import { PublishedPage } from './PublishedPage';
import { SignInPage } from './SignInPage';
import { DiskBanner } from './system/DiskBanner';
import { SystemPage } from './system/SystemPage';
import { useSystemStatus } from './system/use-system-status';

/** Opens admin only for server workspaces and keeps tab selection in the hash.
 * @throws Error when rendered outside StoreProvider.
 */
export function AdminScreen({ tab }: { tab: AdminTab }) {
  const { location: storeLocation } = useChartStore();
  const api = useAccountsApi();
  const account = useAccount();
  const system = useSystemStatus(api);
  useEffect(() => {
    if (storeLocation.kind !== 'server')
      globalThis.location.replace(formatAppRoute({ name: 'library' }));
  }, [storeLocation]);
  if (storeLocation.kind !== 'server' || !api) return null;
  return (
    <>
      <LibraryTopBar>
        <div className="ml-auto">
          <AccountMenu account={account} />
        </div>
      </LibraryTopBar>
      <main className="mx-auto grid w-full max-w-5xl gap-4 px-8 py-8">
        <DiskBanner status={system.status} />
        <h1 className="type-headline text-ink">Admin</h1>
        <Tabs
          value={tab}
          onChange={(next) => {
            globalThis.location.hash = formatAppRoute({ name: 'admin', tab: next });
          }}
        >
          <TabList aria-label="Admin">
            {ADMIN_TABS.map((id) => (
              <Tab key={id} id={id}>
                {ADMIN_TAB_LABELS[id]}
              </Tab>
            ))}
          </TabList>
          <TabPanel id="members">
            <MembersPage api={api} me={account.status === 'ready' ? account.me.id : null} />
          </TabPanel>
          <TabPanel id="published">
            <PublishedPage api={api} />
          </TabPanel>
          <TabPanel id="sign-in">
            <SignInPage api={api} />
          </TabPanel>
          <TabPanel id="assistant">
            <AssistantPage api={api} />
          </TabPanel>
          <TabPanel id="system">
            <SystemPage api={api} {...system} />
          </TabPanel>
        </Tabs>
      </main>
    </>
  );
}
