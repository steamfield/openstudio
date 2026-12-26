/** Coordinates member lists, filters and the admin action dialogs, and the demo's Requests tab. */
import { useRef, useState } from 'react';
import type { AccountsApi } from '../accounts/api';
import { useAccount } from '../accounts/use-account';
import { demoEnabled } from '../app/demo';
import { Button, Loading, Notice, Tab, TabList, TabPanel, Tabs, useLoadingTransition } from '../ui';
import { AccessRequests } from './AccessRequests';
import { CreateInviteDialog } from './CreateInviteDialog';
import { type MemberAction, MemberActionDialog } from './MemberActionDialog';
import { MemberFilters, NoMatchingMembers } from './MemberFilters';
import { MembersTable } from './MembersTable';
import { matchesMemberFilter, type RoleFilter } from './member-filter';
import { OpenInvites } from './OpenInvites';
import { useMembers } from './use-members';

/**
 * The Members tab. On the demo it splits into People and the access Requests queue, which
 * ordinary installs have no route for.
 */
export function MembersPage({ api, me }: { api: AccountsApi; me: string | null }) {
  const [view, setView] = useState<'people' | 'requests'>('people');
  const passwords = useCanResetPasswords();
  if (!demoEnabled()) return <MemberList api={api} me={me} passwords={passwords} />;
  return (
    <Tabs value={view} onChange={setView}>
      <TabList aria-label="Members">
        <Tab id="people">People</Tab>
        <Tab id="requests">Requests</Tab>
      </TabList>
      <TabPanel id="people">
        <MemberList api={api} me={me} passwords={passwords} />
      </TabPanel>
      <TabPanel id="requests">
        <div className="pt-6">
          <AccessRequests api={api} />
        </div>
      </TabPanel>
    </Tabs>
  );
}

/**
 * Whether the server has passwords on, which decides if a reset link can be offered. It is null
 * until the profile loads, so the table never shows an item the server would refuse. A failed
 * profile read leaves the item offered, since the server still refuses what it doesn't allow.
 */
function useCanResetPasswords(): boolean | null {
  const account = useAccount();
  if (account.status === 'loading') return null;
  return account.status === 'ready' ? account.me.passwords : true;
}

/** Loads Members from the server and keeps the filters across action refreshes. */
function MemberList({
  api,
  me,
  passwords,
}: {
  api: AccountsApi;
  me: string | null;
  passwords: boolean | null;
}) {
  const { data, error, refresh, failure, act } = useMembers(api);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<RoleFilter>('all');
  const [inviting, setInviting] = useState(false);
  const [action, setAction] = useState<MemberAction | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const filtering = Boolean(query.trim()) || role !== 'all';
  const members = data?.members.filter((member) => matchesMemberFilter(member, query, role)) ?? [];
  const invites = data?.invites.filter((invite) => matchesMemberFilter(invite, query, role)) ?? [];
  const clear = () => {
    setQuery('');
    setRole('all');
    inputRef.current?.focus();
  };
  const now = Date.now();
  const loading = useLoadingTransition(!data && !error);
  return (
    <div className="grid gap-4 pt-6">
      {error && <Notice tone="danger" title={error} />}
      {loading.visible && (
        <Loading
          label="Loading members and invitations"
          layout="table"
          transition={loading.props}
        />
      )}
      {data && !loading.visible && (
        <>
          <div className="flex items-center justify-between gap-4">
            <output className="type-body text-muted">
              {filtering
                ? `${members.length} of ${data.members.length} members`
                : `${data.members.length} ${data.members.length === 1 ? 'member' : 'members'}. Admins see this page; members don't.`}
            </output>
            <Button variant="primary" onPress={() => setInviting(true)}>
              Create invite link
            </Button>
          </div>
          <MemberFilters
            query={query}
            role={role}
            onQuery={setQuery}
            onRole={setRole}
            inputRef={inputRef}
          />
          {members.length ? (
            me &&
            passwords !== null && (
              <MembersTable
                members={members}
                me={me}
                passwords={passwords}
                now={now}
                onRole={(member) =>
                  void act(() =>
                    api.changeRole(member.id, member.role === 'admin' ? 'member' : 'admin'),
                  )
                }
                onReset={(member) => setAction({ kind: 'reset', member })}
                onRemove={(member) => setAction({ kind: 'remove', member })}
              />
            )
          ) : (
            <NoMatchingMembers
              query={query.trim()}
              role={role}
              total={data.members.length}
              onClear={clear}
            />
          )}
          <OpenInvites
            invites={invites}
            total={data.invites.length}
            members={data.members}
            filtering={filtering}
            query={query.trim()}
            now={now}
            onRevoke={(invite) => void act(() => api.revokeInvite(invite.id))}
          />
        </>
      )}
      {inviting && (
        <CreateInviteDialog
          api={api}
          failure={failure}
          onClose={(created) => {
            setInviting(false);
            if (created) refresh();
          }}
        />
      )}
      {action && (
        <MemberActionDialog
          action={action}
          api={api}
          failure={failure}
          onClose={(changed) => {
            setAction(null);
            if (changed) refresh();
          }}
        />
      )}
    </div>
  );
}
