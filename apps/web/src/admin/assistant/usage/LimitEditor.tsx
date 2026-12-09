/** Edits one member's weekly override within the usage row. */
import { useState } from 'react';
import { AccountError, type AccountsApi } from '../../../accounts/api';
import { Button, Field, NumberField } from '../../../ui';
import type { UsageMember } from './usage-report';

/** Commits an optional dollar amount and keeps field refusals beside its input. */
export function LimitEditor({
  member,
  defaultLimit,
  api,
  onSaved,
  onCancel,
  onFailure,
}: {
  member: UsageMember;
  defaultLimit: number | null;
  api: AccountsApi;
  onSaved: () => Promise<void>;
  onCancel: () => void;
  onFailure: (cause: unknown) => Promise<void>;
}) {
  const [value, setValue] = useState(member.limitUsd);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const first = member.name.split(/\s+/)[0];
  const label = `${member.name}'s weekly limit, US dollars`;
  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api.setMemberLimit(member.memberId, value);
      await onSaved();
      onCancel();
    } catch (cause) {
      if (cause instanceof AccountError && cause.field === 'weeklyUsd') setError(cause.message);
      else await onFailure(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <td colSpan={3} className="py-3">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        className="grid gap-2"
      >
        <Field
          label={label}
          hideLabel
          error={error}
          help={`Clear the field for no limit. Use default puts ${first} back on ${defaultLimit === null ? 'the default, no limit.' : `the $${defaultLimit.toFixed(2)} default.`}`}
        >
          <div className="w-24 shrink-0">
            <NumberField
              label={label}
              value={value}
              onChange={setValue}
              minValue={0}
              step={0.01}
              isDisabled={busy}
            />
          </div>
          <span className="type-caption text-muted">USD a week, for {first} only</span>
        </Field>
        <div className="flex gap-2">
          <Button type="submit" isDisabled={busy}>
            Save limit
          </Button>
          <Button onPress={onCancel} isDisabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </td>
  );
}
