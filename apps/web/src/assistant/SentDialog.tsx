/** Shows the session's next request preview without credentials. */

import { Button, CodeBlock, Dialog } from '../ui';
import type { RequestDisclosure } from './request-disclosure';

/** Renders the human-readable context and exact provider body when one is available. */
export function SentDialog({
  disclosure,
  provider,
  onClose,
}: {
  disclosure: RequestDisclosure;
  /** The other request on offer, when Suggest is available beside Send. */
  suggestion?: RequestDisclosure;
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
        This is the next chart request from your browser to {provider ?? 'the provider you connect'}
        .
      </p>
      <dl className="border-b border-line">
        {disclosure.parts.map((part) => (
          <div
            key={part.label}
            className="grid grid-cols-[--spacing(20)_minmax(0,1fr)] gap-3 border-t border-line py-2"
          >
            <dt className="type-caption text-muted">{part.label}</dt>
            <dd>{part.text}</dd>
          </div>
        ))}
      </dl>
      {disclosure.body === undefined ? (
        <p>Connect a provider to see the request body.</p>
      ) : (
        <CodeBlock title="Request body" code={disclosure.body} language="json" />
      )}
    </Dialog>
  );
}
