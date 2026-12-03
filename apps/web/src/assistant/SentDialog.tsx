/** Shows the session's next request preview without credentials. */

import { Button, CodeBlock, Dialog } from '../ui';
import type { SentPreview } from './assistant-session';

/** Renders the human-readable context and exact provider body when one is available. */
export function SentDialog({
  preview,
  provider,
  onClose,
}: {
  preview: SentPreview;
  provider?: string;
  onClose(): void;
}) {
  return (
    <Dialog
      title={provider ? `What is sent to ${provider}` : 'What is sent'}
      isOpen
      onOpenChange={onClose}
      actions={<Button onPress={onClose}>Close</Button>}
    >
      <p>
        Each request goes from this browser
        {provider ? ` to ${provider}` : ' to the provider you connect'} and nowhere else. This is
        the next one.
      </p>
      <dl className="border-b border-line">
        {preview.parts.map((part) => (
          <div
            key={part.label}
            className="grid grid-cols-[--spacing(20)_minmax(0,1fr)] gap-3 border-t border-line py-2"
          >
            <dt className="type-caption text-muted">{part.label}</dt>
            <dd>{part.text}</dd>
          </div>
        ))}
      </dl>
      {preview.body === undefined ? (
        <p>Connect a provider to see the request body.</p>
      ) : (
        <CodeBlock title="Request body" code={preview.body} language="json" />
      )}
    </Dialog>
  );
}
