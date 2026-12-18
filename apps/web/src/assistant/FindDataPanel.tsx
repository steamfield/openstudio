/** Setup, progress and review for a public-data request. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { outlineQuery } from '@openstudio/core/opendata/query-outline';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatAppRoute } from '../app/routes';
import type { useConnectOpenData } from '../opendata/useConnectOpenData';
import { Button, Checkbox, Disclosure, Field, Icon, Notice, TextField } from '../ui';
import {
  OPENDATA_GET_KEY_COPY,
  OPENDATA_KEY_COPY,
  OPENDATA_PASTE_COPY,
  REMEMBER_DEVICE_COPY,
} from './assistant-copy';
import type { AssistantSession, AssistantView } from './assistant-session';
import { ConnectionModelPicker } from './ConnectionModelPicker';
import { DataPlanCard } from './DataPlanCard';
import { DescribeData } from './DescribeData';
import { FindDataSteps } from './FindDataSteps';
import { rememberAllowed } from './keys/vault';
import { ReplyText } from './ReplyText';
import { SetupCard } from './SetupCard';
import { SetupStep } from './SetupStep';

/** Connects an OpenData key without exposing it in the request. */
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
  // The session validates submissions; an earlier refusal must allow a corrected key.
  return (
    <form
      noValidate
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

/** Guides setup and renders progress, model prose and the proposed public-data plan. */
export function FindDataPanel({
  openData,
  view,
  session,
  changing,
  onCancel,
  onSignInStart,
  onRememberError,
  save,
  onDisconnect,
  onModelChosen,
  onRequest,
}: {
  openData: ReturnType<typeof useConnectOpenData>;
  view: AssistantView;
  session: AssistantSession;
  changing: boolean;
  onCancel(): void;
  onSignInStart(): void;
  onRememberError(message: string | undefined): void;
  save(): Promise<boolean>;
  onDisconnect(): void;
  onModelChosen(): void;
  onRequest(text?: string): void;
}) {
  const [importing, setImporting] = useState(false);
  const [pasting, setPasting] = useState(false);
  const stepsRef = useRef<HTMLElement>(null);
  const focusAfterConnect = useRef(false);
  const data = view.findData;
  useEffect(() => {
    if (data?.needs === 'send') focusAfterConnect.current = false;
    if (focusAfterConnect.current && data?.needs !== 'opendata' && data?.needs !== 'send') {
      const frame = requestAnimationFrame(() => {
        focusAfterConnect.current = false;
        stepsRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [data?.needs]);
  const refreshOpenData = openData.refresh;
  useEffect(() => {
    if (data?.needs === 'opendata') void refreshOpenData();
  }, [data?.needs, refreshOpenData]);
  const sql = data?.proposal?.proposal.sql;
  const params = data?.proposal?.proposal.params;
  const outline = useMemo(() => outlineQuery(sql ?? '', params), [sql, params]);
  if (!data) return null;
  const connected = view.connection.state === 'connected' ? view.connection : undefined;
  const done = Boolean(openData.line) && !openData.finishing;
  const modelDone = Boolean(connected?.model) && !changing;
  const modelSetup = data.needs === 'model' || changing;
  const ready = done && modelDone && data.needs !== 'opendata' && data.needs !== 'model';
  const noPlan = Boolean(
    data.completed && !data.running && !data.proposal && !data.error && !data.needs,
  );
  const provider = connected ? PROVIDERS[connected.key.provider].label : 'your model provider';
  const openDataStatus = openData.line?.email ? `Connected as ${openData.line.email}` : 'Connected';
  const setup = Boolean(data.needs && data.needs !== 'send') || changing;
  const stepOneReadOnly =
    !ready && (!done || data.needs === 'opendata') && !openData.finishing && view.readOnly;
  const keyFormVisible = pasting && !view.readOnly && !openData.finishing && !openData.waiting;
  return (
    <div className="min-h-0 flex-1 overflow-auto border-b border-line">
      {data.request.revision && (
        <div className="flex flex-col items-start gap-2 border-b border-line p-3">
          <Button variant="text" onPress={session.cancelDataRevision}>
            Back to chat
          </Button>
          <p className="type-body-strong text-ink">{data.request.question}</p>
          <p className="type-caption text-muted">
            Review the new rows before replacing your chart’s data. You can undo the replacement.
          </p>
        </div>
      )}
      {ready ? (
        <section
          aria-label={`OpenData and ${provider} connected`}
          className="flex h-control min-w-0 items-center gap-2 border-b border-line px-3 text-ink"
        >
          <Icon name="check-circle" />
          <span
            className="type-caption min-w-0 truncate text-ink-2"
            title={`OpenData and ${provider} connected`}
          >
            OpenData and {provider} connected
          </span>
        </section>
      ) : (
        <section ref={stepsRef} tabIndex={-1} aria-label="Find data steps">
          <ol className="flex flex-col gap-4 p-3">
            <SetupStep
              number={1}
              title="OpenData"
              state={done && data.needs !== 'opendata' ? 'done' : 'current step'}
              status={done ? openDataStatus : undefined}
              action={
                done ? (
                  <Button variant="ghost" isDisabled={view.readOnly} onPress={onDisconnect}>
                    Disconnect
                  </Button>
                ) : undefined
              }
            >
              {(!done || data.needs === 'opendata') && (
                <>
                  {openData.finishing ? (
                    <p className="type-body text-ink-2">Finishing OpenData connection</p>
                  ) : view.readOnly ? (
                    <p className="type-caption text-muted">This chart is read-only in this tab.</p>
                  ) : data.needs === 'opendata' ? (
                    <>
                      <p className="type-body text-ink-2">
                        A free OpenData account finds and queries public datasets.
                      </p>
                      {openData.waiting ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="type-body text-ink-2">Waiting for OpenData</p>
                          <Button onPress={openData.cancel}>Cancel</Button>
                        </div>
                      ) : (
                        <div>
                          <Button
                            variant={modelSetup ? 'secondary' : 'primary'}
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
                        <Disclosure
                          label="Paste a key instead"
                          isExpanded={pasting}
                          onExpandedChange={setPasting}
                        >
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
                  ) : null}
                  {data.needs === 'opendata' && data.error && !keyFormVisible && (
                    <Notice tone="danger" title={data.error} />
                  )}
                </>
              )}
              {openData.notice && <p className="type-caption text-muted">{openData.notice}</p>}
              {openData.error && <Notice tone="danger" title={openData.error} />}
            </SetupStep>
            <SetupStep
              number={2}
              title="Model"
              state={modelDone ? 'done' : done ? 'current step' : 'not started'}
              status={
                connected && (done || modelDone) && !changing
                  ? modelDone
                    ? `${provider} · ${connected.models.find((model) => model.id === connected.model)?.label ?? connected.model}`
                    : `${provider} connected`
                  : undefined
              }
            >
              {done && connected && !connected.model && !changing ? (
                <>
                  <p className="type-body text-ink-2">
                    Choose the model that will write the query. You can change it later from the
                    composer.
                  </p>
                  <ConnectionModelPicker
                    connected={connected}
                    onChoose={(model) => {
                      session.chooseModel(model);
                      onModelChosen();
                    }}
                    disabled={view.readOnly || view.running}
                  />
                </>
              ) : (
                modelSetup && (
                  <SetupCard
                    intro="findData"
                    onCancel={changing ? onCancel : undefined}
                    onSignInStart={onSignInStart}
                    onRememberError={onRememberError}
                    view={view}
                    session={session}
                    save={save}
                  />
                )
              )}
            </SetupStep>
          </ol>
        </section>
      )}
      {view.readOnly && !stepOneReadOnly && (
        <p className="type-caption p-3 text-muted">This chart is read-only in this tab.</p>
      )}
      {ready && openData.notice && (
        <p className="type-caption px-3 text-muted">{openData.notice}</p>
      )}
      {ready && openData.error && (
        <div className="px-3">
          <Notice tone="danger" title={openData.error} />
        </div>
      )}
      <FindDataSteps activity={view.activity} steps={data.steps} running={data.running} />
      {data.reply && (
        <article aria-label="Assistant reply" className="p-3">
          <ReplyText text={data.reply} />
        </article>
      )}
      {ready && (data.needs === 'send' || noPlan) && (
        <DescribeData
          summary={data.request.summary}
          provider={provider}
          disabled={view.readOnly}
          onRequest={onRequest}
        />
      )}
      {noPlan && (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
          <Button isDisabled={view.readOnly || setup} onPress={() => onRequest()}>
            Ask differently
          </Button>
          <Button
            variant="text"
            isDisabled={view.readOnly}
            href={formatAppRoute({ name: 'new', view: 'find', q: data.request.question })}
          >
            Find other data
          </Button>
        </div>
      )}
      {data.error && data.needs !== 'opendata' && (
        <div className="px-3">
          <Notice
            tone="danger"
            title={data.error}
            actions={
              !data.needs ? (
                <Button isDisabled={view.readOnly || data.running} onPress={session.retryFindData}>
                  Retry
                </Button>
              ) : undefined
            }
          >
            {data.detail && <Disclosure label="Details">{data.detail}</Disclosure>}
          </Notice>
        </div>
      )}
      {data.proposal && (
        <DataPlanCard
          proposed={data.proposal}
          outline={outline}
          busy={importing || data.running || view.readOnly || setup}
          primary={!setup}
          onUse={() => {
            setImporting(true);
            void session.useProposal().finally(() => setImporting(false));
          }}
        />
      )}
    </div>
  );
}
