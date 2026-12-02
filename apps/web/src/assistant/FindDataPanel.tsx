/** Setup, progress and review for a public-data request. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { outlineQuery } from '@openstudio/core/opendata/query-outline';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { useConnectOpenData } from '../opendata/useConnectOpenData';
import { Button, Checkbox, Disclosure, Field, Notice, TextField } from '../ui';
import {
  FIND_DATA_DONE_COPY,
  FIND_DATA_MODEL_COPY,
  findDataPrivacyCopy,
  OPENDATA_GET_KEY_COPY,
  OPENDATA_KEY_COPY,
  OPENDATA_PASTE_COPY,
  OPENDATA_SETUP_COPY,
  REMEMBER_DEVICE_COPY,
} from './assistant-copy';
import type { AssistantSession, AssistantView } from './assistant-session';
import { DataPlanCard } from './DataPlanCard';
import { FindDataSteps } from './FindDataSteps';
import { rememberAllowed } from './keys/vault';
import { SetupCard } from './SetupCard';

function OpenDataKeyForm({
  view,
  session,
  onConnecting,
  onConnected,
}: {
  view: AssistantView;
  session: AssistantSession;
  onConnecting(): void;
  onConnected(): Promise<void>;
}) {
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(true);
  const [connecting, setConnecting] = useState(false);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!key.trim() || connecting || view.readOnly) return;
        setConnecting(true);
        onConnecting();
        void session
          .connectOpenData(key.trim(), remember && rememberAllowed(location.hostname))
          .then(() => {
            if (session.view().findData?.needs !== 'opendata') setKey('');
            return onConnected();
          })
          .finally(() => setConnecting(false));
      }}
    >
      <p className="type-body">{OPENDATA_PASTE_COPY}</p>
      <Field
        label={OPENDATA_KEY_COPY}
        layout="stack"
        error={view.findData?.error}
        help={
          <Button
            variant="text"
            href="https://tryopendata.ai/settings/api-keys?name=OpenStudio"
            target="_blank"
            rel="noopener noreferrer"
          >
            {OPENDATA_GET_KEY_COPY}
          </Button>
        }
      >
        <TextField
          label={OPENDATA_KEY_COPY}
          type="password"
          value={key}
          onChange={setKey}
          isMono
          isDisabled={connecting || view.readOnly}
        />
      </Field>
      {rememberAllowed(location.hostname) && (
        <Checkbox
          label={REMEMBER_DEVICE_COPY}
          value={remember}
          onChange={setRemember}
          isDisabled={connecting || view.readOnly}
          description="Off, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it."
        />
      )}
      <div>
        <Button
          variant="secondary"
          type="submit"
          isDisabled={!key.trim() || connecting || view.readOnly}
        >
          {connecting ? 'Connecting' : 'Use this key'}
        </Button>
      </div>
    </form>
  );
}

export function FindDataPanel({
  openData,
  view,
  session,
  changing,
  onCancel,
  onSignInStart,
  onRememberError,
  save,
  onUsed,
}: {
  openData: ReturnType<typeof useConnectOpenData>;
  view: AssistantView;
  session: AssistantSession;
  changing: boolean;
  onCancel(): void;
  onSignInStart(): void;
  onRememberError(message: string | undefined): void;
  save(): Promise<boolean>;
  onUsed(): void;
}) {
  const [importing, setImporting] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const stepsRef = useRef<HTMLElement>(null);
  const focusAfterConnect = useRef(false);
  const data = view.findData;
  useEffect(() => {
    if (focusAfterConnect.current && data?.needs !== 'opendata') {
      focusAfterConnect.current = false;
      stepsRef.current?.focus();
    }
  }, [data?.needs]);
  useEffect(() => {
    if (disconnected && !view.running && data) {
      setDisconnected(false);
      session.findData(data.request);
    }
  }, [disconnected, view.running, data, session]);
  const sql = data?.proposal?.proposal.sql;
  const params = data?.proposal?.proposal.params;
  const outline = useMemo(() => outlineQuery(sql ?? '', params), [sql, params]);
  if (!data) return null;
  const connected = view.connection.state === 'connected' ? view.connection : undefined;
  const done = data.running || Boolean(data.proposal) || data.needs === 'model';
  const focusSteps = () => stepsRef.current?.focus();
  return (
    <div className="min-h-0 overflow-auto border-b border-line">
      <section ref={stepsRef} tabIndex={-1} aria-label="Find data steps">
        <ol className="flex flex-col gap-3 p-3">
          <li className="flex gap-2">
            <span className="type-body-strong">1</span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h3 className="type-body-strong text-ink">OpenData</h3>
              {!done && (
                <a
                  className="type-body text-ink-2 underline focus-visible:focus-ring"
                  href="https://tryopendata.ai/sign-up"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {OPENDATA_SETUP_COPY}
                </a>
              )}
              {openData.finishing ? (
                <p className="type-body text-muted">Finishing OpenData connection</p>
              ) : view.readOnly ? (
                <p className="type-caption text-muted">This chart is read-only in this tab.</p>
              ) : data.needs === 'opendata' ? (
                <>
                  {openData.waiting ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="type-body text-muted">Waiting for OpenData</p>
                      <Button onPress={openData.cancel}>Cancel</Button>
                    </div>
                  ) : (
                    <div>
                      <Button
                        variant="primary"
                        onPress={() => {
                          focusAfterConnect.current = true;
                          void openData.start();
                        }}
                      >
                        Connect OpenData
                      </Button>
                    </div>
                  )}
                  {openData.blocked && (
                    <Button onPress={() => void openData.sameTab()}>Connect in this tab</Button>
                  )}
                  {!openData.waiting && (
                    <Disclosure label="Paste a key instead">
                      <OpenDataKeyForm
                        view={view}
                        session={session}
                        onConnected={openData.refresh}
                        onConnecting={() => {
                          focusAfterConnect.current = true;
                        }}
                      />
                    </Disclosure>
                  )}
                </>
              ) : done ? (
                <>
                  <p className="type-caption break-words text-muted">
                    {openData.line?.email
                      ? `Connected to OpenData as ${openData.line.email}`
                      : 'Connected to OpenData'}
                  </p>
                  <div>
                    <Button
                      variant="text"
                      onPress={() => {
                        void openData.disconnect().then((forgot) => {
                          if (forgot) {
                            session.stop();
                            setDisconnected(true);
                          }
                        });
                      }}
                    >
                      Disconnect
                    </Button>
                  </div>
                </>
              ) : null}
              {openData.notice && <p className="type-body text-muted">{openData.notice}</p>}
              {openData.error && <Notice tone="danger" title={openData.error} />}
            </div>
          </li>
          <li className="flex gap-2">
            <span className="type-body-strong">2</span>
            <div className="min-w-0 flex-1">
              <h3 className="type-body-strong">{FIND_DATA_MODEL_COPY}</h3>
              {connected && !changing && (
                <p className="type-caption text-muted">{FIND_DATA_DONE_COPY}</p>
              )}
              {(data.needs === 'model' || changing) && (
                <SetupCard
                  intro="findData"
                  onCancel={changing ? onCancel : undefined}
                  onSignInStart={onSignInStart}
                  onRememberError={onRememberError}
                  view={view}
                  session={session}
                  save={save}
                />
              )}
            </div>
          </li>
        </ol>
      </section>
      <p className="type-caption px-3 pb-3 text-muted">
        {findDataPrivacyCopy(
          connected ? PROVIDERS[connected.key.provider].label : 'your model provider',
        )}
      </p>
      <FindDataSteps steps={data.steps} running={data.running} />
      {data.error && data.needs !== 'opendata' && (
        <div className="px-3">
          <Notice
            tone="danger"
            title={data.error}
            actions={
              !data.needs ? (
                <Button onPress={() => session.findData(data.request)}>Retry</Button>
              ) : undefined
            }
          />
        </div>
      )}
      {data.proposal && (
        <DataPlanCard
          proposed={data.proposal}
          outline={outline}
          busy={importing || data.running || view.readOnly}
          onUse={() => {
            setImporting(true);
            onUsed();
            void session.useProposal().finally(() => setImporting(false));
          }}
          onRevise={(text) => {
            session.reviseProposal(text);
            focusSteps();
          }}
        />
      )}
    </div>
  );
}
