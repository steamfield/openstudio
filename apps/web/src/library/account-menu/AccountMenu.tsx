/** Provides the signed-in member's account actions in library and admin top bars. */
import { useEffect, useState } from 'react';
import { type AccountState, useAccountsApi } from '../../accounts/use-account';
import { ADMIN_TAB_LABELS, ADMIN_TABS } from '../../app/routes';
import { forgetTabRequests } from '../../opendata/pending-request';
import { demoEnabled, forgetMember } from '../../store/demo-mode';
import {
  Button,
  DialogPresence,
  Icon,
  Menu,
  type MenuItem,
  type MenuSection,
  Notice,
  Skeleton,
} from '../../ui';
import { AssistantUsage } from './AssistantUsage';
import { PasswordDialog } from './PasswordDialog';
import { TokensDialog } from './TokensDialog';

/** Renders account actions once the member profile is available.
 * @throws Error when called outside StoreProvider.
 */
export function AccountMenu({ account }: { account: AccountState }) {
  const api = useAccountsApi();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutProblem, setSignOutProblem] = useState<string>();
  const [dialog, setDialog] = useState<'tokens' | 'password' | null>(null);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (account.status === 'failed')
      console.error('Could not load the account menu.', account.error);
  }, [account]);
  if (api && account.status === 'loading') return <Skeleton className="h-3 w-16" />;
  if (account.status !== 'ready' || !api) return null;
  const { me } = account;
  async function signOut() {
    setSigningOut(true);
    setSignOutProblem(undefined);
    try {
      const response = await fetch('/sign-out', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'manual',
      });
      // Only the server's redirect means the session ended; any other answer left it alive.
      if (response.type !== 'opaqueredirect')
        throw new Error(`Sign-out answered ${response.status}.`);
    } catch (cause) {
      console.error('Could not sign out.', cause);
      setSignOutProblem('Could not sign out. Try again.');
      setSigningOut(false);
      return;
    }
    forgetTabRequests();
    if (demoEnabled()) {
      forgetMember();
      window.location.assign('/app/');
    } else window.location.assign('/sign-in');
  }
  const accountItems: MenuItem[] = [
    { id: 'tokens', label: 'Agent tokens', onAction: () => setDialog('tokens') },
  ];
  if (me.passwords && me.hasPassword)
    accountItems.push({
      id: 'password',
      label: 'Change password',
      onAction: () => setDialog('password'),
    });
  const sections: MenuSection[] = [{ id: 'account', items: accountItems }];
  if (me.role === 'admin')
    sections.push({
      id: 'admin',
      title: 'Admin',
      items: ADMIN_TABS.map((id) => ({
        id,
        label: ADMIN_TAB_LABELS[id],
        onAction: () => {
          location.hash = `#/admin/${id}`;
        },
      })),
    });
  sections.push({
    id: 'session',
    items: [
      { id: 'sign-out', label: 'Sign out', onAction: () => void signOut(), isDisabled: signingOut },
    ],
  });
  return (
    <>
      <Menu
        label="Account"
        placement="bottom end"
        trigger={
          <Button variant="ghost">
            {me.name}
            <Icon name="caret-down" />
          </Button>
        }
        header={
          <div className="type-body grid w-72 gap-1 wrap-anywhere">
            <p className="type-body-strong text-ink">{me.name}</p>
            <p className="text-muted">{me.email}</p>
            <p className="type-caption text-muted">
              {me.role === 'admin' ? 'Admin' : 'Member'} of {me.workspace}
            </p>
          </div>
        }
        sections={sections}
        footer={<AssistantUsage api={api} />}
      />
      <DialogPresence>
        {dialog === 'tokens' && <TokensDialog api={api} onClose={() => setDialog(null)} />}
      </DialogPresence>
      <DialogPresence>
        {dialog === 'password' && (
          <PasswordDialog
            api={api}
            onClose={() => setDialog(null)}
            onChanged={() => {
              setDialog(null);
              setChanged(true);
            }}
          />
        )}
      </DialogPresence>
      {(changed || signOutProblem) && (
        <section
          aria-label="Notification"
          className="fixed right-4 bottom-4 z-10 max-w-96 bg-canvas px-4"
        >
          <Notice
            tone={signOutProblem ? 'danger' : 'info'}
            title={signOutProblem ?? 'Password changed. Your other sessions were signed out.'}
          />
        </section>
      )}
    </>
  );
}
