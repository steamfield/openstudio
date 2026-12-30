/** Shows the next browser request without credentials, separately from later tool traffic. */
import { useState } from 'react';
import { Button, CodeBlock, Dialog, Segmented } from '../ui';
import type { RequestDisclosure } from './request-disclosure';

/** Compares the available actions without changing the draft or sending anything. */
export function SentDialog({
  disclosure,
  suggestion,
  nextStep,
  onClose,
}: {
  disclosure: RequestDisclosure;
  suggestion?: RequestDisclosure;
  nextStep?: RequestDisclosure;
  onClose(): void;
}) {
  const [action, setAction] = useState('send');
  const choices = [
    { value: 'send', label: 'Send', request: disclosure },
    ...(suggestion
      ? [{ value: 'suggest', label: 'Suggest from this request', request: suggestion }]
      : []),
    ...(nextStep ? [{ value: 'quick', label: 'Explore chart ideas', request: nextStep }] : []),
  ];
  const selected = choices.find((choice) => choice.value === action) ?? choices[0];
  const { provider } = selected.request;
  return (
    <Dialog
      title={provider ? `What is sent to ${provider}` : 'What is sent'}
      isOpen
      onOpenChange={onClose}
      actions={<Button onPress={onClose}>Close</Button>}
    >
      {choices.length > 1 && (
        <Segmented
          label="Preview action"
          options={choices}
          value={selected.value}
          onChange={setAction}
          wrap
        />
      )}
      <RequestDetails key={selected.value} disclosure={selected.request} />
    </Dialog>
  );
}

function RequestDetails({ disclosure }: { disclosure: RequestDisclosure }) {
  return (
    <>
      <p>{disclosure.summary}</p>
      <dl className="border-b border-line">
        {disclosure.parts.map((part) => (
          <div
            key={part.label}
            className="grid grid-cols-[--spacing(20)_minmax(0,1fr)] gap-3 border-t border-line py-2"
          >
            <dt className="type-caption text-muted">{part.label}</dt>
            <dd className="wrap-anywhere">{part.text}</dd>
          </div>
        ))}
      </dl>
      {disclosure.body === undefined ? (
        <p>{disclosure.blocked ?? 'No request is ready to send.'}</p>
      ) : (
        <>
          <p className="type-caption text-muted">
            First request only. Later tool results depend on the reply.
          </p>
          <CodeBlock title="Request body" code={disclosure.body} language="json" />
        </>
      )}
    </>
  );
}
