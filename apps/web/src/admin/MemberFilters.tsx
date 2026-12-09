/** Renders the shared name, email and role filter controls and empty member result. */
import type { Ref } from 'react';
import { Button, Segmented, TextField } from '../ui';
import type { RoleFilter } from './member-filter';

/** Offers identity search beside the three role choices. */
export function MemberFilters({
  query,
  role,
  onQuery,
  onRole,
  inputRef,
}: {
  query: string;
  role: RoleFilter;
  onQuery: (query: string) => void;
  onRole: (role: RoleFilter) => void;
  inputRef: Ref<HTMLInputElement>;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-80 max-w-full">
        <TextField
          label="Filter members by name or email"
          placeholder="Filter by name or email"
          value={query}
          onChange={onQuery}
          inputRef={inputRef}
        />
      </div>
      <Segmented
        label="Role"
        value={role}
        onChange={onRole}
        options={[
          { value: 'all', label: 'All' },
          { value: 'admin', label: 'Admins' },
          { value: 'member', label: 'Members' },
        ]}
      />
    </div>
  );
}

/** Replaces the member table when nothing matches the current filters. */
export function NoMatchingMembers({
  query,
  role,
  total,
  onClear,
}: {
  query: string;
  role: RoleFilter;
  total: number;
  onClear: () => void;
}) {
  return (
    <div className="grid justify-items-start gap-3 border-t border-line-strong py-6">
      <p className="type-headline-small">
        No {role === 'admin' ? 'admins' : 'members'} match "{query}".
      </p>
      <p className="type-body text-muted">
        {role === 'all'
          ? `Clear the filter to see all ${total} members.`
          : `The filter looks at names and emails. Try All roles, or clear the filter to see all ${total} members.`}
      </p>
      <Button onPress={onClear}>Clear filter</Button>
    </div>
  );
}
