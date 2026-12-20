/** Creates an email-bound invite and presents its one-time URL. */
import { useState } from 'react';
import { AccountError, type AccountsApi, type CreatedLink, type Role } from '../accounts/api';
import { Button, Dialog, Field, Notice, Segmented, TextField } from '../ui';
import { LinkDialog } from './LinkDialog';
import { memberDate, memberTime } from './member-times';

/** Keeps refusals in the invitation form and discards the URL when dismissed. */
export function CreateInviteDialog({
  api,
  failure,
  onClose,
}: {
  api: AccountsApi;
  failure: (cause: unknown, inDialog: boolean) => string;
  onClose: (created: boolean) => void;
}) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [emailError, setEmailError] = useState<string>();
  const [link, setLink] = useState<(CreatedLink & { email: string }) | null>(null);
  const create = async () => {
    setBusy(true);
    setError(undefined);
    setEmailError(undefined);
    try {
      const result = await api.createInvite({ email, role });
      setLink({ ...result, email: result.invite.email ?? email });
    } catch (cause) {
      const message = failure(cause, true);
      if (
        cause instanceof AccountError &&
        (cause.field === 'email' || cause.code === 'email_taken')
      )
        setEmailError(message);
      else setError(message);
    } finally {
      setBusy(false);
    }
  };
  if (link)
    return (
      <LinkDialog
        title={`Invite link for ${link.email}`}
        label="Invite link"
        url={link.url}
        delivery={link.delivery}
        recipient={link.email}
        message={`This is the only time the link is shown. It works once and expires on ${memberDate(link.expiresAt, Date.now())} at ${memberTime(link.expiresAt)}.`}
        onDone={() => onClose(true)}
      />
    );
  return (
    <Dialog
      title="Create invite link"
      isOpen
      onOpenChange={() => onClose(false)}
      actions={
        <>
          <Button onPress={() => onClose(false)}>Cancel</Button>
          <Button variant="primary" isDisabled={busy} onPress={() => void create()}>
            Create link
          </Button>
        </>
      }
    >
      {error && <Notice tone="danger" title={error} />}
      <Field label="Email" layout="stack" error={emailError}>
        <TextField label="Email" autoFocus value={email} onChange={setEmail} isDisabled={busy} />
      </Field>
      <Field label="Role" layout="stack">
        <Segmented
          label="Role"
          value={role}
          onChange={setRole}
          isDisabled={busy}
          options={[
            { value: 'member', label: 'Member' },
            { value: 'admin', label: 'Admin' },
          ]}
        />
      </Field>
      <p>
        If email is configured, OpenStudio sends the link to this address. You can also copy it. It
        works once and expires in 7 days.
      </p>
    </Dialog>
  );
}
