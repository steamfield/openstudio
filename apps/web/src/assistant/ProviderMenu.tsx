/** Presents the assistant's provider, key and conversation cost in the panel header. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { useState } from 'react';
import { Button, Popover } from '../ui';
import { AssistantAction } from './AssistantAction';
import type { AssistantSession, AssistantView, Connection } from './assistant-session';

/** Keeps provider actions available without a separate model footer. */
export function ProviderMenu({
  view,
  connected,
  session,
  onChange,
}: {
  view: AssistantView;
  connected: Extract<Connection, { state: 'connected' }>;
  session: AssistantSession;
  onChange(): void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      label="Provider, key and cost"
      isOpen={open}
      onOpenChange={setOpen}
      trigger={<AssistantAction name="Provider, key and cost" icon="provider" />}
    >
      <div className="flex flex-col gap-2">
        <p className="type-body-strong">{PROVIDERS[connected.key.provider].label}</p>
        <p className="type-caption text-muted">
          {PROVIDERS[connected.key.provider].label}
          {connected.key.label ? ` key ${connected.key.label}` : ''},{' '}
          {connected.key.remembered ? 'remembered on this device' : 'this tab only'}
        </p>
        {view.costUsd !== undefined && (
          <p className="type-caption text-muted">This conversation: ${view.costUsd.toFixed(3)}</p>
        )}
        <Button
          isDisabled={view.readOnly || view.running}
          onPress={() => {
            setOpen(false);
            onChange();
          }}
        >
          Change provider
        </Button>
        <Button
          isDisabled={view.readOnly}
          onPress={() => {
            setOpen(false);
            void session.forget();
          }}
        >
          Forget key
        </Button>
      </div>
    </Popover>
  );
}
