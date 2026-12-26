/** Displays the ordered member rows with names, activity and admin actions. */
import type { MemberSummary } from '../accounts/api';
import { MemberMenu } from './MemberMenu';
import { lastActiveLabel } from './member-times';

/** Lists members in server order, omitting actions for the signed-in member.
 * @throws RangeError when a member activity timestamp cannot be formatted.
 */
export function MembersTable({
  members,
  me,
  passwords,
  now,
  onRole,
  onReset,
  onRemove,
}: {
  members: MemberSummary[];
  me: string;
  passwords: boolean;
  now: number;
  onRole: (member: MemberSummary) => void;
  onReset: (member: MemberSummary) => void;
  onRemove: (member: MemberSummary) => void;
}) {
  return (
    <table aria-label="Members" className="type-body w-full table-fixed text-left">
      <thead className="type-body-strong border-b border-line-strong">
        <tr>
          <th scope="col" className="w-1/4 py-2 pr-4">
            Name
          </th>
          <th scope="col" className="w-1/3 py-2 pr-4">
            Email
          </th>
          <th scope="col" className="w-1/6 py-2 pr-4">
            Role
          </th>
          <th scope="col" className="py-2 pr-4">
            Last active
          </th>
          <th scope="col" className="w-10">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {members.map((member) => (
          <tr key={member.id} className="border-b border-line">
            <td className="py-3 pr-4">
              <span className="block truncate" title={member.name}>
                {member.name}
                {member.id === me && <span className="text-muted"> (you)</span>}
              </span>
            </td>
            <td className="py-3 pr-4">
              <span className="block truncate text-muted" title={member.email}>
                {member.email}
              </span>
            </td>
            <td className="py-3 pr-4">{member.role === 'admin' ? 'Admin' : 'Member'}</td>
            <td className="py-3 pr-4 text-muted">{lastActiveLabel(member.lastActiveAt, now)}</td>
            <td className="py-3 text-right">
              {member.id !== me && (
                <MemberMenu
                  member={member}
                  passwords={passwords}
                  onRole={() => onRole(member)}
                  onReset={() => onReset(member)}
                  onRemove={() => onRemove(member)}
                />
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
