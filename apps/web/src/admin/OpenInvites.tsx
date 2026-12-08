/** Displays filtered open invite metadata and revocation controls. */
import type { AccountLink, MemberSummary } from '../accounts/api';
import { Button } from '../ui';
import { inviteExpiryLabel } from './member-times';

/** Shows only matching invites while retaining the full member list for attribution. */
export function OpenInvites({
  invites,
  total,
  members,
  filtering,
  query,
  now,
  onRevoke,
}: {
  invites: AccountLink[];
  total: number;
  members: MemberSummary[];
  filtering: boolean;
  query: string;
  now: number;
  onRevoke: (invite: AccountLink) => void;
}) {
  const filtered = filtering && total > 0;
  return (
    <section className="grid gap-3 pt-6" aria-label="Open invites">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="type-heading">Open invites</h2>
        {filtered && (
          <p className="type-body text-muted">
            {invites.length} of {total} match
          </p>
        )}
      </div>
      {invites.length ? (
        <table aria-label="Open invites" className="type-body w-full table-fixed text-left">
          <thead className="type-body-strong border-b border-line-strong">
            <tr>
              <th scope="col" className="w-1/3 py-2 pr-4">
                Email
              </th>
              <th scope="col" className="w-1/6 py-2 pr-4">
                Role
              </th>
              <th scope="col" className="py-2 pr-4">
                Created by
              </th>
              <th scope="col" className="py-2 pr-4">
                Expires
              </th>
              <th scope="col" className="w-28">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {invites.map((invite) => (
              <tr key={invite.id} className="border-b border-line">
                <td className="py-3 pr-4">
                  <span className="block truncate" title={invite.email ?? undefined}>
                    {invite.email}
                  </span>
                </td>
                <td className="py-3 pr-4">{invite.role === 'admin' ? 'Admin' : 'Member'}</td>
                <td className="py-3 pr-4">
                  <span className="block truncate">
                    {members.find(({ id }) => id === invite.createdBy)?.name ?? 'A former member'}
                  </span>
                </td>
                <td className="py-3 pr-4 text-muted">{inviteExpiryLabel(invite.expiresAt, now)}</td>
                <td className="py-3 text-right">
                  <Button variant="text" onPress={() => onRevoke(invite)}>
                    Revoke invite
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="type-body text-muted">
          {filtered ? `No open invites match "${query}".` : 'No open invites.'}
        </p>
      )}
    </section>
  );
}
