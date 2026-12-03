/** The same explicit model choice in setup and the composer. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Field, Icon, Popover, TextField } from '../ui';
import type { Connection } from './assistant-session';
import { ModelPicker } from './ModelPicker';

export function ConnectionModelPicker({
  connected,
  onChoose,
  disabled,
  compact = false,
}: {
  connected: Extract<Connection, { state: 'connected' }>;
  onChoose(model: string): void;
  disabled: boolean;
  compact?: boolean;
}) {
  return connected.key.provider === 'custom' ? (
    <CustomModel
      key={connected.model}
      model={connected.model}
      onChoose={onChoose}
      disabled={disabled}
      compact={compact}
    />
  ) : (
    <ModelPicker
      models={connected.models}
      value={connected.model}
      onChange={onChoose}
      isDisabled={disabled}
      suggestedOrder={PROVIDERS[connected.key.provider].suggestedModels}
      compact={compact}
    />
  );
}

/** Commits an endpoint model on blur or closing the picker. */
function CustomModel({
  model,
  onChoose,
  disabled,
  compact,
}: {
  model: string;
  onChoose(model: string): void;
  disabled: boolean;
  compact: boolean;
}) {
  const [draft, setDraft] = useState(model);
  const label = model || 'Choose a model';
  const commit = () => {
    if (draft.trim()) onChoose(draft.trim());
    else setDraft(model);
  };
  return (
    <Popover
      label="Model"
      onOpenChange={(open) => {
        if (!open) commit();
      }}
      trigger={
        <AriaButton
          aria-label={`Model: ${label}`}
          isDisabled={disabled}
          className={`${compact ? 'type-caption max-w-40 px-1' : 'type-body w-full justify-between rounded-xs border border-line-control bg-canvas px-2 data-hovered:border-line-strong data-disabled:border-line data-disabled:bg-panel'} flex h-control min-w-0 cursor-pointer items-center gap-1 ${model ? 'text-ink-2' : 'text-accent'} data-focus-visible:focus-ring data-disabled:text-muted`}
        >
          <span className="truncate">{label}</span>
          <Icon name="caret-down" />
        </AriaButton>
      }
    >
      <Field label="Model" layout="stack" help="Untested. The model must support tool calls.">
        <TextField
          label="Model"
          value={draft}
          onChange={setDraft}
          isDisabled={disabled}
          onBlur={commit}
        />
      </Field>
    </Popover>
  );
}
