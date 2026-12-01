/** Shows the session's next request preview without credentials. */

import { CodeBlock, Dialog } from '../ui';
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
    >
      <div className="max-h-96 overflow-auto">
        <p>
          Each request goes from this browser
          {provider ? ` to ${provider}` : ' to the provider you connect'} and nowhere else. This is
          the next one.
        </p>
        <dl className="grid gap-3 py-3">
          {preview.parts.map((part) => (
            <div key={part.label}>
              <dt className="type-body-strong text-ink">{part.label}</dt>
              <dd>{part.text}</dd>
            </div>
          ))}
        </dl>
        {preview.body === undefined ? (
          <p>Connect a provider to see the request body.</p>
        ) : (
          <CodeBlock title="Request body" code={preview.body} />
        )}
      </div>
    </Dialog>
  );
}
