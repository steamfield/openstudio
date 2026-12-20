/** Confirms member removal or reset and presents newly issued reset links. */
import { useState } from 'react';
import type { AccountsApi, CreatedLink, MemberSummary } from '../accounts/api';
import { Button, Dialog, Notice } from '../ui';
import { LinkDialog } from './LinkDialog';
import { expiryLabel } from './member-times';

/** The member and destructive action currently awaiting confirmation. */
export interface MemberAction {
  kind: 'reset' | 'remove';
  member: MemberSummary;
}

/** Performs the confirmed member action and keeps any refusal in its dialog. */
export function MemberActionDialog({
  action,
  api,
  failure,
  onClose,
}: {
  action: MemberAction;
  api: AccountsApi;
  failure: (cause: unknown, inDialog: boolean) => string;
  onClose: (changed: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<CreatedLink | null>(null);
  const first = action.member.name.split(/\s+/)[0];
  const reset = action.kind === 'reset';
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (reset) setLink(await api.createReset(action.member.id));
      else {
        await api.removeMember(action.member.id);
        onClose(true);
      }
    } catch (cause) {
      setError(failure(cause, true));
    } finally {
      setBusy(false);
    }
  };
  if (link)
    return (
      <LinkDialog
        title={`Reset link for ${first}`}
        label="Reset link"
        url={link.url}
        delivery={link.delivery}
        recipient={link.delivery === 'sent' ? action.member.email : first}
        message={`This is the only time it is shown. It works once and expires ${expiryLabel(link.expiresAt, Date.now())}.`}
        onDone={() => onClose(true)}
      />
    );
  return (
    <Dialog
      isOpen
      title={reset ? `Create a reset link for ${first}?` : `Remove ${action.member.name}?`}
      onOpenChange={() => onClose(false)}
      actions={
        <>
          <Button autoFocus onPress={() => onClose(false)}>
            Cancel
          </Button>
          <Button variant="primary" isDisabled={busy} onPress={() => void confirm()}>
            {reset ? 'Create reset link' : 'Remove member'}
          </Button>
        </>
      }
    >
      {error && <Notice tone="danger" title={error} />}
      {reset ? (
        <>
          <p>
            {action.member.name} is signed out everywhere, and their agent tokens stop working, as
            soon as you create it. Unsaved edits in their open tabs are kept and save after they
            sign in again.
          </p>
          <p>
            If email is configured, OpenStudio sends the link to {action.member.email}. It works
            once, for 1 hour.
          </p>
        </>
      ) : (
        <>
          <p>
            {first} is signed out everywhere and their agent tokens stop working. They can't sign in
            again unless you invite them.
          </p>
          <p>Their charts stay in the library.</p>
        </>
      )}
    </Dialog>
  );
}
