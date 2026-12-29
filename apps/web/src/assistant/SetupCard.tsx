/** Presents the first-run explanation and the available provider connection paths. */

import { useState } from 'react';
import { Button, Checkbox, Field, Notice, NumberField, Select } from '../ui';
import type { AssistantSession, AssistantView } from './assistant-session';
import { DEFAULT_SIGN_IN_LIMITS } from './keys/openrouter-pkce';
import { rememberAllowed } from './keys/vault';
import { pendingOperation, requestDisclosure } from './request-disclosure';
import { SetupForms } from './SetupForms';
import { useSignIn } from './useSignIn';

const EXPIRY_OPTIONS = [1, 7, 30, 90, 180, 365].map((days) => ({
  value: String(days),
  label: `In ${days} days`,
}));

/**
 * Which setup this is: `first` explains the assistant before anything is connected in this
 * browser, `reconnect` asks again once it has been connected before, and `change` picks a new
 * provider while the current one stays connected.
 */
export type SetupIntro = 'first' | 'reconnect' | 'change' | 'findData';

/** Renders first-run, waiting, pasted-key and endpoint setup states. */
export function SetupCard({
  session,
  view,
  intro,
  save,
  onSignInStart,
  onRememberError,
  onCancel,
}: {
  session: AssistantSession;
  view: AssistantView;
  intro: SetupIntro;
  save(): Promise<boolean>;
  onSignInStart(): void;
  onRememberError(message: string | undefined): void;
  /** Leaves `change` setup with the current provider still connected. */
  onCancel?(): void;
}) {
  const disclosure = requestDisclosure({ operation: pendingOperation(view, false), view });
  const WaitingHeading = intro === 'findData' ? 'h4' : 'h3';
  const [page, setPage] = useState<'first' | 'paste' | 'endpoint'>('first');
  const [remember, setRemember] = useState(false);
  const [limitUsd, setLimitUsd] = useState(DEFAULT_SIGN_IN_LIMITS.limitUsd);
  const [expiry, setExpiry] = useState(String(DEFAULT_SIGN_IN_LIMITS.expiresInDays));
  const mayRemember = rememberAllowed(location.hostname);
  const checking = view.connection.state === 'checking';
  const signIn = useSignIn(
    session,
    { limitUsd, expiresInDays: Number(expiry) },
    remember && mayRemember,
    save,
    onSignInStart,
    onRememberError,
  );
  const rememberControl = (
    <Checkbox
      label="Remember on this device"
      value={remember}
      onChange={setRemember}
      isDisabled={!mayRemember || checking || signIn.waiting || view.readOnly}
      description={
        mayRemember
          ? 'Off, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it.'
          : 'This address is shared with other sites, so keys can’t be remembered here.'
      }
    />
  );
  const organization = view.organization;
  const notice =
    organization?.status !== 'on' && (organization?.status !== 'off' || !organization.ownKeys)
      ? organization?.notice
      : undefined;
  const sameTabControl = (
    <Button variant="text" onPress={signIn.sameTab} isDisabled={view.readOnly || checking}>
      Open OpenRouter in this tab
    </Button>
  );
  if (organization?.ownKeys === false)
    return <div className="p-3">{notice && <Notice title={notice} />}</div>;
  return (
    <div className={intro === 'findData' ? 'flex flex-col gap-2' : 'flex flex-col gap-3 p-3'}>
      {notice && <Notice title={notice} />}
      {signIn.error && <Notice tone="danger" title={signIn.error} />}
      {signIn.waiting ? (
        <>
          <WaitingHeading
            className={
              intro === 'findData' ? 'type-body-strong text-ink' : 'type-headline-small text-ink'
            }
          >
            Finish in the OpenRouter window
          </WaitingHeading>
          <p
            className={intro === 'findData' ? 'type-body text-ink-2' : 'type-body-large text-ink-2'}
          >
            Sign in there and approve the key. This panel picks it up as soon as you do.
          </p>
          <div className="self-start">
            <Button onPress={signIn.cancel}>Cancel</Button>
          </div>
          <p className="type-caption text-muted">
            No window? Your browser may have blocked it. {sameTabControl}. The chart is saved and
            reopens when you come back.
          </p>
        </>
      ) : page === 'first' ? (
        <>
          {intro !== 'first' && <p className="type-caption text-muted">{disclosure.summary}</p>}
          {intro === 'first' ? (
            <>
              <h3 className="type-headline-small text-ink">Ask for a change in plain words</h3>
              <p className="type-body-large text-ink-2">
                The assistant changes this chart with the same controls the inspector shows, lists
                each change under its reply, and Undo takes it back.
              </p>
              <p className="type-body-large text-ink-2">
                {disclosure.summary} Chart settings, column names, types, ranges and up to 50
                category values per field can be included even with rows off.
              </p>
              <p className="type-body-large text-ink-2">
                You choose whether to share current chart rows and images separately in What is
                sent.
              </p>
              <h4 className="type-label-strong border-t border-line-strong pt-3 text-ink">
                Connect a provider
              </h4>
            </>
          ) : intro === 'change' ? (
            <div className="flex items-center gap-2">
              <h3 className="type-label-strong flex-1 text-ink">Change provider</h3>
              {/* Leaving change mode mid-check would let the pending connect swap providers unseen. */}
              <Button variant="text" onPress={onCancel} isDisabled={checking}>
                Cancel
              </Button>
            </div>
          ) : intro === 'reconnect' ? (
            <div className="flex flex-col gap-1">
              <h3 className="type-label-strong text-ink">Connect again</h3>
              <p className="type-caption text-muted">
                A key kept for this tab only is gone once the tab closes. Everything else works
                without one.
              </p>
            </div>
          ) : onCancel ? (
            <div className="self-start">
              <Button variant="text" onPress={onCancel} isDisabled={checking}>
                Cancel
              </Button>
            </div>
          ) : null}
          {intro === 'change' &&
            view.connection.state === 'connected' &&
            !view.connection.organization &&
            organization?.status === 'on' && (
              <Button
                onPress={() => void session.useOrganization()}
                isDisabled={checking || view.readOnly}
              >
                Use this workspace's assistant
              </Button>
            )}
          <div className="flex gap-3">
            <div className="w-24">
              <Field label="Spend limit" layout="stack">
                <NumberField
                  label="Spend limit in US dollars"
                  value={limitUsd}
                  onChange={(value) => {
                    if (value !== null) setLimitUsd(value);
                  }}
                  minValue={0.01}
                  maxValue={999999.99}
                  step={0.01}
                  unit="USD"
                  isRequired
                />
              </Field>
            </div>
            <div className="w-35">
              <Field label="Key expires" layout="stack">
                <Select
                  label="Key expires"
                  value={expiry}
                  options={EXPIRY_OPTIONS}
                  onChange={setExpiry}
                />
              </Field>
            </div>
          </div>
          <div className="self-start">
            <Button
              variant="primary"
              onPress={signIn.signIn}
              isDisabled={checking || view.readOnly}
            >
              Sign in with OpenRouter
            </Button>
          </div>
          <p className="type-caption text-muted">
            OpenRouter opens in a new window and makes a key with this limit and expiry. You can
            change both there.
          </p>
          {signIn.error && sameTabControl}
          {rememberControl}
          {view.connectError && <Notice tone="danger" title={view.connectError} />}
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <p
              className={
                intro === 'findData' ? 'type-body text-ink-2' : 'type-body-large text-ink-2'
              }
            >
              Already have an OpenRouter, OpenAI, Anthropic or Gemini key, or a model running on
              this computer?
            </p>
            <div className="flex gap-2">
              <Button onPress={() => setPage('paste')}>Paste a key</Button>
              <Button onPress={() => setPage('endpoint')}>Use an endpoint</Button>
            </div>
          </div>
        </>
      ) : (
        <SetupForms
          compact={intro === 'findData'}
          endpoint={page === 'endpoint'}
          view={view}
          session={session}
          remember={remember && mayRemember}
          rememberControl={rememberControl}
          onBack={() => setPage('first')}
        />
      )}
    </div>
  );
}
