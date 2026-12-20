/** Shows a newly created secret once and lets the admin copy it. */
import { useState } from 'react';
import { Input, TextField } from 'react-aria-components';
import { Button, Dialog, Notice } from '../ui';
import { adminFailure } from './admin-failure';

/** Displays a read-only link until the dialog is dismissed. */
export function LinkDialog({
  title,
  label,
  url,
  message,
  recipient,
  delivery,
  onDone,
}: {
  title: string;
  label: string;
  url: string;
  message: string;
  recipient: string;
  delivery?: 'sent' | 'failed';
  onDone: () => void;
}) {
  const instruction =
    delivery === 'sent'
      ? `Email sent to ${recipient}.`
      : delivery === 'failed'
        ? 'Email delivery could not be confirmed. Copy the link and share it directly.'
        : `Send it to ${recipient} yourself.`;
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError(null);
    } catch (cause) {
      setError(adminFailure(cause));
    }
  };
  return (
    <Dialog
      title={title}
      isOpen
      onOpenChange={() => onDone()}
      actions={
        <Button variant="primary" onPress={onDone}>
          Done
        </Button>
      }
    >
      {error && <Notice tone="danger" title={error} />}
      <div className="flex items-center gap-2">
        <TextField aria-label={label} value={url} isReadOnly className="min-w-0 flex-1">
          <Input className="type-data h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink data-focus-visible:focus-ring" />
        </TextField>
        {copied ? (
          <output className="type-body">Copied.</output>
        ) : (
          <Button onPress={() => void copy()}>Copy link</Button>
        )}
      </div>
      <p>
        {instruction} {message}
      </p>
    </Dialog>
  );
}
