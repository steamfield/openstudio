/** Presents the assistant's provider, key and conversation cost in the panel header. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { useState } from 'react';
import type { useConnectOpenData } from '../opendata/useConnectOpenData';
import { Button, Popover } from '../ui';
import { AssistantAction } from './AssistantAction';
import type { AssistantSession, AssistantView, Connection } from './assistant-session';
import { usageDetails } from './session-usage';
import { usageLines } from './usage-words';

/** Keeps provider actions available without a separate model footer. */
export function ProviderMenu({
  view,
  connected,
  session,
  onChange,
  openData,
}: {
  view: AssistantView;
  connected: Extract<Connection, { state: 'connected' }>;
  session: AssistantSession;
  onChange(): void;
  openData?: {
    line: NonNullable<ReturnType<typeof useConnectOpenData>['line']>;
    disconnect(): void;
  };
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      label="Provider, key and cost"
      isOpen={open}
      onOpenChange={setOpen}
      trigger={<AssistantAction name="Provider, key and cost" icon="provider" />}
    >
      <div className="flex min-w-0 flex-col gap-2">
        {openData && (
          <div className="flex min-w-0 flex-col gap-2 border-b border-line pb-2">
            <p className="type-body-strong">OpenData</p>
            <p
              className="type-caption truncate text-muted"
              title={openData.line.email ? `Connected as ${openData.line.email}` : 'Connected'}
            >
              {openData.line.email ? `Connected as ${openData.line.email}` : 'Connected'}
            </p>
            <Button
              isDisabled={view.readOnly}
              onPress={() => {
                setOpen(false);
                openData.disconnect();
              }}
            >
              Disconnect OpenData
            </Button>
          </div>
        )}
        {connected.organization ? (
          <>
            <p className="type-body-strong">Assistant</p>
            <p className="type-caption text-muted">
              Through {view.organization?.host}, on this workspace's key.
            </p>
            {view.organization?.usage &&
              usageLines(view.organization.usage).map((line) => (
                <p key={line} className="type-caption text-muted">
                  {line}
                </p>
              ))}
          </>
        ) : (
          <>
            <p className="type-body-strong">{PROVIDERS[connected.key.provider].label}</p>
            <p className="type-caption text-muted">
              {PROVIDERS[connected.key.provider].label}
              {connected.key.label ? ` key ${connected.key.label}` : ''},{' '}
              {connected.key.remembered ? 'remembered on this device' : 'this tab only'}
            </p>
          </>
        )}
        {view.usage && (
          <div className="flex flex-col gap-1 border-t border-line pt-2">
            <p className="type-body-strong">This conversation</p>
            {usageDetails(view.usage).map((line) => (
              <p className="type-caption text-muted" key={line}>
                {line}
              </p>
            ))}
          </div>
        )}
        {view.organization?.ownKeys !== false && (
          <Button
            isDisabled={view.readOnly || view.running}
            onPress={() => {
              setOpen(false);
              onChange();
            }}
          >
            Change provider
          </Button>
        )}
        {!connected.organization && (
          <Button
            isDisabled={view.readOnly}
            onPress={() => {
              setOpen(false);
              void session.forget();
            }}
          >
            Forget key
          </Button>
        )}
      </div>
    </Popover>
  );
}
