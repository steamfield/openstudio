/** Presents the three admin actions for someone else's member row. */
import type { MemberSummary } from '../accounts/api';
import { Button, Menu } from '../ui';

/** Opens row actions aligned with the table's trailing edge. */
export function MemberMenu({
  member,
  onRole,
  onReset,
  onRemove,
}: {
  member: MemberSummary;
  onRole: () => void;
  onReset: () => void;
  onRemove: () => void;
}) {
  return (
    <Menu
      label={`Actions for ${member.name}`}
      placement="bottom end"
      trigger={<Button variant="ghost" icon="overflow" aria-label={`More for ${member.name}`} />}
      sections={[
        {
          id: 'member',
          items: [
            {
              id: 'role',
              label: member.role === 'admin' ? 'Make member' : 'Make admin',
              onAction: onRole,
            },
            { id: 'reset', label: 'Create reset link', onAction: onReset },
          ],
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
