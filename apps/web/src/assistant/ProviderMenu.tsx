/** Presents the assistant's provider, key and conversation cost in the panel header. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Button, Popover, Tooltip } from '../ui';
import type { AssistantSession, AssistantView, Connection } from './assistant-session';

/** Draws the panel's compact actions with an accessible name and a matching tooltip. */
export function AssistantAction({
  name,
  tooltip = name,
  icon,
  disabled,
  primary,
  onPress,
}: {
  name: string;
  tooltip?: string;
  icon: 'send' | 'suggest' | 'rows' | 'provider' | 'stop';
  disabled?: boolean;
  primary?: boolean;
  onPress?: () => void;
}) {
  const paths = {
    send: 'M128 216V40M56 112l72-72 72 72',
    suggest: 'M48 208V144M112 208V48M176 208V96M240 208V16',
    rows: 'M32 48h192v160H32zM32 96h192M32 144h192M96 48v160',
    provider: 'M32 64h192M32 128h192M32 192h192M80 48v32M176 112v32M112 176v32',
    stop: 'M64 64h128v128H64z',
  };
  return (
    <Tooltip content={tooltip}>
      <AriaButton
        aria-label={name}
        isDisabled={disabled}
        onPress={onPress}
        className={`inline-flex h-control w-control shrink-0 cursor-pointer items-center justify-center rounded-xs transition-chrome data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:text-muted ${primary ? 'bg-accent text-accent-ink data-hovered:bg-ink data-disabled:bg-panel' : 'text-ink-2 data-hovered:bg-panel'}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 256 256"
          fill="none"
          stroke="currentColor"
          strokeWidth="16"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-icon"
        >
          <path d={paths[icon]} />
        </svg>
      </AriaButton>
    </Tooltip>
  );
}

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
