/** Collects pasted keys and custom-endpoint settings with field-level validation. */

import type { ProviderId } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { type ReactNode, useState } from 'react';
import { Button, Field, Notice, Select, TextField } from '../ui';
import type { AssistantSession, AssistantView } from './assistant-session';

const PROVIDER_OPTIONS = (['openrouter', 'openai', 'anthropic', 'gemini'] as const).map(
  (value) => ({ value, label: PROVIDERS[value].label }),
);

/** Renders the two credential forms, keeping keys in component memory only. */
export function SetupForms({
  endpoint,
  compact = false,
  session,
  view,
  remember,
  rememberControl,
  onBack,
}: {
  endpoint: boolean;
  compact?: boolean;
  session: AssistantSession;
  view: AssistantView;
  remember: boolean;
  rememberControl: ReactNode;
  onBack(): void;
}) {
  const Heading = compact ? 'h4' : 'h3';
  const [provider, setProvider] = useState<Exclude<ProviderId, 'custom'>>('openrouter');
  const [key, setKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const checking = view.connection.state === 'checking';
  const keyUrl = PROVIDERS[provider].limitedKeyUrl;
  const keyLabel = endpoint ? 'Key, if it needs one' : `${PROVIDERS[provider].label} key`;
  const canConnect = endpoint ? Boolean(baseUrl.trim() && model.trim()) : Boolean(key.trim());
  const connect = () =>
    void session.connect({
      provider: endpoint ? 'custom' : provider,
      key: key.trim(),
      ...(endpoint ? { baseUrl: baseUrl.trim(), model: model.trim() } : {}),
      remember,
    });
  return (
    <form
      aria-label="Connect assistant provider"
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canConnect || checking || view.readOnly) return;
        connect();
      }}
    >
      <Heading className={compact ? 'type-body-strong text-ink' : 'type-headline-small text-ink'}>
        {endpoint ? 'Use an OpenAI-compatible endpoint' : 'Paste a key'}
      </Heading>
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
            isDisabled={checking || view.readOnly}
          />
        </Field>
      ) : (
        <Field
          label="Provider"
          layout="stack"
          help="OpenRouter, OpenAI, Anthropic or Google Gemini."
        >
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
          !endpoint &&
          keyUrl && (
            <>
              <Button variant="text" href={keyUrl} target="_blank" rel="noopener noreferrer">
                Make a key with a spend limit at {new URL(keyUrl).hostname}
              </Button>
              . It goes only to {PROVIDERS[provider].label}.
            </>
          )
        }
      >
        <TextField
          label={keyLabel}
          type="password"
          value={key}
          onChange={setKey}
          isMono
          isDisabled={checking || view.readOnly}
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
              isDisabled={checking || view.readOnly}
            />
          </Field>
          {view.connectError && <Notice tone="danger" title={view.connectError} />}
        </>
      )}
      {rememberControl}
      <div className="self-start">
        <Button
          variant="primary"
          type="submit"
          isDisabled={!canConnect || checking || view.readOnly}
        >
          {checking ? 'Connecting' : endpoint && view.connectError ? 'Try again' : 'Connect'}
        </Button>
      </div>
      <div className="self-start">
        <Button variant="text" onPress={onBack} isDisabled={checking}>
          Back to all providers
        </Button>
      </div>
    </form>
  );
}
