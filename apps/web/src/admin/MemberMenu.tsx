/** Presents the admin actions for someone else's member row. */
import type { MemberSummary } from '../accounts/api';
import { Button, Menu } from '../ui';

/**
 * Opens row actions aligned with the table's trailing edge. Reset links are offered only when
 * the server has passwords on, since a reset link sets a password.
 */
export function MemberMenu({
  member,
  passwords,
  onRole,
  onReset,
  onRemove,
}: {
  member: MemberSummary;
  passwords: boolean;
  onRole: () => void;
  onReset: () => void;
  onRemove: () => void;
}) {
  const memberItems = [
    {
      id: 'role',
      label: member.role === 'admin' ? 'Make member' : 'Make admin',
      onAction: onRole,
    },
  ];
  if (passwords) memberItems.push({ id: 'reset', label: 'Create reset link', onAction: onReset });
  return (
    <Menu
      label={`Actions for ${member.name}`}
      placement="bottom end"
      trigger={<Button variant="ghost" icon="overflow" aria-label={`More for ${member.name}`} />}
      sections={[
        {
          id: 'member',
          items: memberItems,
        },
        {
          id: 'danger',
          items: [
            {
              id: 'remove',
              label: `Remove ${member.name.split(/\s+/)[0]}`,
              isDanger: true,
              onAction: onRemove,
            },
          ],
        },
      ]}
    />
  );
}
