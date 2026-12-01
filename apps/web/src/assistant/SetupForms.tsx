/** Collects pasted keys and custom-endpoint settings with field-level validation. */

import type { ProviderId } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { type ReactNode, useState } from 'react';
import { Button, Field, Notice, Select, TextField, useFieldContext } from '../ui';
import type { AssistantSession, AssistantView } from './assistant-session';

const PROVIDER_OPTIONS = (['openrouter', 'openai', 'anthropic', 'gemini'] as const).map(
  (value) => ({ value, label: PROVIDERS[value].label }),
);

/** Renders the two credential forms, keeping keys in component memory only. */
export function SetupForms({
  endpoint,
  session,
  view,
  remember,
  rememberControl,
  onBack,
}: {
  endpoint: boolean;
  session: AssistantSession;
  view: AssistantView;
  remember: boolean;
  rememberControl: ReactNode;
  onBack(): void;
}) {
  const [provider, setProvider] = useState<ProviderId>('openrouter');
  const [key, setKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const checking = view.connection.state === 'checking';
  const keyLabel = endpoint ? 'Key, if it needs one' : `${PROVIDERS[provider].label} key`;
  const canConnect = endpoint ? Boolean(baseUrl.trim() && model.trim()) : Boolean(key.trim());
  const connect = () =>
    void session.connect({
      provider: endpoint ? 'custom' : provider,
      key: key.trim(),
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      remember,
    });
  return (
    <>
      <h3 className="type-headline-small text-ink">
        {endpoint ? 'Use an OpenAI-compatible endpoint' : 'Paste a key'}
      </h3>
      {endpoint ? (
        <Field
          label="Base URL"
          layout="stack"
          help="Any server that speaks the OpenAI chat API, such as Ollama, LM Studio or a company gateway."
        >
          <TextField
            label="Base URL"
            value={baseUrl}
            onChange={setBaseUrl}
            isMono
            isDisabled={checking}
          />
        </Field>
      ) : (
        <Field label="Provider" layout="stack">
          <Select
            label="Provider"
            options={PROVIDER_OPTIONS}
            value={provider}
            onChange={(value) => {
              setProvider(value);
              setKey('');
            }}
            isDisabled={checking}
          />
        </Field>
      )}
      <Field
        label={keyLabel}
        layout="stack"
        error={!endpoint ? view.connectError : undefined}
        help={
          !endpoint && (
            <Button variant="text" href={PROVIDERS[provider].limitedKeyUrl}>
              Make a key with a spend limit
            </Button>
          )
        }
      >
        <KeyInput
          label={keyLabel}
          value={key}
          onChange={setKey}
          disabled={checking || view.readOnly}
        />
      </Field>
      {endpoint && (
        <>
          <Field
            label="Model"
            layout="stack"
            help="The model name the server lists. It must support tool calls; untested models may make poor changes."
          >
            <TextField
              label="Model"
              value={model}
              onChange={setModel}
              isMono
              isDisabled={checking}
            />
          </Field>
          {view.connectError && <Notice tone="danger" title={view.connectError} />}
        </>
      )}
      {rememberControl}
      <Button
        variant="primary"
        onPress={connect}
        isDisabled={!canConnect || checking || view.readOnly}
      >
        {checking ? 'Connecting' : 'Connect'}
      </Button>
      <Button variant="text" onPress={onBack} isDisabled={checking}>
        Back to all providers
      </Button>
    </>
  );
}

/** Uses Field's description for the password input, which has no design-system primitive. */
function KeyInput({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  disabled: boolean;
}) {
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');
  return (
    <label className="w-full">
      <span className="sr-only">{label}</span>
      <input
        type="password"
        autoComplete="off"
        value={value}
        disabled={disabled}
        aria-invalid={field?.isInvalid}
        aria-describedby={description || undefined}
        onChange={(event) => onChange(event.target.value)}
        className="type-data h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink aria-invalid:border-danger focus-visible:focus-ring"
      />
    </label>
  );
}
