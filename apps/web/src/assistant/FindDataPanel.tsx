/** Setup, progress and review for a public-data request. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { outlineQuery } from '@openstudio/core/opendata/query-outline';
import { isPendingData } from '@openstudio/core/pending-data';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { useEditor } from '../editor/EditorProvider';
import { stageOpeningSearch } from '../opendata/opening-search';
import type { useConnectOpenData } from '../opendata/useConnectOpenData';
import { Button, Disclosure, Icon, Notice } from '../ui';
import type { AssistantSession, AssistantView } from './assistant-session';
import { ConnectionModelPicker } from './ConnectionModelPicker';
import { DataPlanCard } from './DataPlanCard';
import { DescribeData } from './DescribeData';
import { reviewCopy } from './data-review-copy';
import { FindDataSteps } from './FindDataSteps';
import { ImportOptions } from './ImportOptions';
import { OpenDataKeyForm, OpenDataWait } from './keys/OpenDataKeyForm';
import { ReplyText } from './ReplyText';
import { pendingOperation, requestDisclosure } from './request-disclosure';
import { SetupCard } from './SetupCard';
import { SetupStep } from './SetupStep';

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
  focusReview,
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
  focusReview: boolean;
}) {
  const { chartId, state } = useEditor();
  const { pendingOwner } = useChartStore();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusReview) heading.current?.focus();
  }, [focusReview]);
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
  const keyFormVisible =
    data.needs === 'opendata' &&
    pasting &&
    !view.readOnly &&
    !openData.finishing &&
    !openData.waiting;
  return (
    <div className="min-h-0 flex-1 overflow-auto border-b border-line">
      {(data.request.revision || data.running || data.proposal || data.visibility) && (
        <div className="flex flex-col items-start gap-2 border-b border-line p-3">
          <div className="flex flex-wrap gap-3">
            <Button variant="text" onPress={session.hideReview}>
              Back to chat
            </Button>
            {data.proposal && (
              <Button variant="text" onPress={session.cancelDataRevision}>
                Discard
              </Button>
            )}
          </div>
          {data.request.revision && (
            <>
              <p className="type-body-strong text-ink">{data.request.question}</p>
              <p className="type-caption text-muted">
                Review the new rows before replacing your chart’s data. You can undo the
                replacement.
              </p>
            </>
          )}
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
                        <OpenDataWait connect={openData} onPaste={() => setPasting(true)} />
                      ) : (
                        <div>
                          <Button
                            variant={modelSetup ? 'secondary' : 'primary'}
                            onPress={() => {
                              setPasting(false);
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
                          onExpandedChange={(expanded) => {
                            if (expanded) focusAfterConnect.current = true;
                            setPasting(expanded);
                          }}
                        >
                          <OpenDataKeyForm
                            connect={openData}
                            defaultRemember
                            error={keyFormVisible ? (openData.error ?? data.error) : undefined}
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
              {openData.notice && (
                <p aria-live="polite" className="type-caption text-muted">
                  {openData.notice}
                </p>
              )}
              {openData.error && !keyFormVisible && <Notice tone="danger" title={openData.error} />}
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
        <p aria-live="polite" className="type-caption px-3 text-muted">
          {openData.notice}
        </p>
      )}
      {ready && openData.error && (
        <div className="px-3">
          <Notice tone="danger" title={openData.error} />
        </div>
      )}
      {data.proposal && data.review && (
        <DataPlanCard
          heading={heading}
          proposed={data.proposal}
          outline={outline}
          review={data.review}
          busy={data.running || !!data.checking}
        >
          <ImportOptions
            review={data.review}
            request={data.request}
            previous={data.previous}
            rows={data.proposal.result.rows.length}
            session={session}
            busy={view.running || data.running || view.readOnly || setup || !!data.checking}
            draft={data.draft}
            primary={!setup && !data.draft?.trim()}
            onEdit={(text) => onRequest(text ?? (data.draft || undefined))}
          />
        </DataPlanCard>
      )}
      <FindDataSteps
        activity={view.activity}
        steps={data.steps}
        running={data.running}
        proposal={data.proposal?.proposal}
      />
      {data.reply && (
        <article aria-label="Assistant reply" className="p-3">
          <ReplyText text={data.reply} />
        </article>
      )}
      {ready && (data.needs === 'send' || noPlan) && (
        <DescribeData
          summary={data.request.summary}
          privacy={requestDisclosure({ operation: pendingOperation(view), view }).summary}
          disabled={view.readOnly}
          onRequest={onRequest}
        />
      )}
      {noPlan && (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
          <Button isDisabled={view.readOnly || setup} onPress={() => onRequest()}>
            Ask differently
          </Button>
          {isPendingData(state.history.present) ? (
            <Button
              variant="text"
              isDisabled={view.readOnly}
              onPress={() => {
                location.hash = formatAppRoute({ name: 'new', view: 'find', chartId });
                stageOpeningSearch(chartId, data.request, pendingOwner);
              }}
            >
              Find other data
            </Button>
          ) : (
            <Button
              variant="text"
              isDisabled={view.readOnly}
              href={formatAppRoute({ name: 'new', view: 'find', q: data.request.question })}
            >
              Find other data
            </Button>
          )}
        </div>
      )}
      {data.error && !(view.readOnly && data.review) && data.needs !== 'opendata' && (
        <div className="px-3">
          <Notice
            tone="danger"
            title={data.error}
            actions={
              data.error === reviewCopy.noQuery ? (
                <Button
                  isDisabled={view.readOnly}
                  href={formatAppRoute({
                    name: 'new',
                    view: 'find',
                    q: data.draft?.trim() || data.request.question,
                  })}
                >
                  Start a new search
                </Button>
              ) : !data.needs && data.review?.status !== 'stale' ? (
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
    </div>
  );
}
