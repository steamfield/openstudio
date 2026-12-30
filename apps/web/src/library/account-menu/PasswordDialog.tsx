/** Changes the member's password with field refusals supplied by the server. */
import { ForbiddenError, SignedOutError, StoreUnavailableError } from '@openstudio/library/errors';
import { useState } from 'react';
import { AccountError, type AccountsApi } from '../../accounts/api';
import { Button, Dialog, Field, Notice, TextField } from '../../ui';

/** Submits passwords exactly as typed and reports success to the account menu. */
export function PasswordDialog({
  api,
  onClose,
  onChanged,
}: {
  api: AccountsApi;
  onClose(): void;
  onChanged(): void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<AccountError>();
  const [problem, setProblem] = useState<string>();
  async function change() {
    setPending(true);
    setRefusal(undefined);
    setProblem(undefined);
    try {
      await api.changePassword({ current, next });
      onChanged();
    } catch (cause) {
      if (cause instanceof AccountError && (cause.field === 'current' || cause.field === 'next'))
        setRefusal(cause);
      else setProblem(accountFailure(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      title="Change password"
      isOpen
      onOpenChange={() => onClose()}
      actions={
        <>
          <Button variant="ghost" onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" isDisabled={pending} onPress={() => void change()}>
            Change password
          </Button>
        </>
      }
    >
      <form
        noValidate
        onChange={() => setRefusal(undefined)}
        className="grid min-w-0 gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) void change();
        }}
      >
        <Field
          label="Current password"
          layout="stack"
          error={refusal?.field === 'current' ? refusal.message : undefined}
        >
          <TextField
            label="Current password"
            autoFocus
            type="password"
            value={current}
            onChange={setCurrent}
          />
        </Field>
        <Field
          label="New password"
          layout="stack"
          help="At least 12 characters."
          error={refusal?.field === 'next' ? refusal.message : undefined}
        >
          <TextField label="New password" type="password" value={next} onChange={setNext} />
        </Field>
        {problem && <Notice tone="danger" title={problem} />}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** Returns an expected refusal verbatim and logs unexpected failures with their original cause. */
function accountFailure(cause: unknown): string {
  if (
    cause instanceof AccountError ||
    cause instanceof SignedOutError ||
    cause instanceof ForbiddenError ||
    cause instanceof StoreUnavailableError
  )
    return cause.message;
  console.error('Could not complete the account action.', cause);
  return 'Could not complete the request. Try again, or reload the page.';
}
