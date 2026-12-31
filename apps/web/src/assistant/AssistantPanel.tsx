/** Composes the assistant's connection, transcript, request and provider controls. */

import { PROVIDERS } from '@openstudio/assistant/providers';
import type { ReplyChange, TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { parseRef } from '@openstudio/core/chart-ref';
import { tableOf } from '@openstudio/core/spec-kind';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStickToBottom } from 'use-stick-to-bottom';
import { LazySurface } from '../app/LazySurface';
import { useChartStore } from '../app/StoreProvider';
import { changeSection } from '../editor/change-section';
import { useDraftLink } from '../editor/draft-link';
import { useEditor } from '../editor/EditorProvider';
import { partAfterHistory } from '../editor/state/selection';
import { hasSourceColumns } from '../editor/state/source-data';
import { DatasetChoice } from '../opendata/DatasetChoice';
import { useConnectOpenData } from '../opendata/useConnectOpenData';
import {
  Button,
  DialogPresence,
  Loading,
  Notice,
  useLoadingStage,
  useLoadingTransition,
  Working,
} from '../ui';
import { AssistantFrame, AssistantPlaceholder } from './AssistantFrame';
import { type AssistantDraft, changeDraft, useAssistantDraft } from './assistant-draft';
import type { RetryOptions } from './assistant-session';
import { CompareValues } from './CompareValues';
import { Composer, RequestRecovery } from './Composer';
import { Conversation, RetryButtons } from './Conversation';
import { NEXT_STEP_SUGGEST_REQUEST } from './chart-request';
import { connectedBefore, markConnected } from './connected-before';
import { destination } from './data-review';
import { FindDataPanel } from './FindDataPanel';
import { ImportReceipt, useRemainingRequest } from './ImportReceipt';
import type { KeyLine } from './keys/vault';
import { NextStep } from './NextStep';
import { chatMode } from './open-data-revision';
import { ProviderMenu } from './ProviderMenu';
import { ReplaceReview, ReviewLeaveGuard, ReviewResult } from './ReviewResult';
import { pendingOperation, type RequestOperation, requestDisclosure } from './request-disclosure';
import { useRequestTarget } from './request-target';
import { SentDialog } from './SentDialog';
import { ImagePermission } from './SentPopover';
import { SetupCard } from './SetupCard';
import { usageSummary } from './session-usage';
import { useAssistant } from './useAssistant';
import { useRevealChanges } from './useRevealChanges';
import { useFinishSignIn } from './useSignIn';

const loadNewChartSuggest = () => import('./NewChartSuggest');

// The registry has no target-removal metadata. These changes retain the ref they remove
// or hide, so pressing their row still opens and marks the owning section.
const PART_REMOVING_OPERATIONS: ReadonlySet<ReplyChange['operation']> = new Set([
  'annotation.remove',
  'tableColumn.hide',
]);

/** What the shell passes the panel. */
export interface AssistantPanelProps {
  onClose(): void;
  /** Whether the shell is showing the mounted panel. Defaults to true. */
  isOpen?: boolean;
  /** Whether the Visualize inspector is showing beside the panel, so changes can be revealed in it. */
  inspectorShown?: boolean;
}

/** Renders the assistant panel region using the open chart's session. */
export default function AssistantPanel({
  onClose,
  isOpen = true,
  inspectorShown = false,
}: AssistantPanelProps) {
  const { view, session } = useAssistant(isOpen);
  useRevealChanges(view.transcript.entries, isOpen && inspectorShown);
  const editor = useEditor();
  const { pendingOwner } = useChartStore();
  const { signedOut, routeStep, social } = editor.state;
  useLayoutEffect(() => {
    void signedOut;
    void routeStep;
    void social.scope;
    void social.enabled;
    session.reviewContextChanged(pendingOwner);
  }, [session, pendingOwner, signedOut, routeStep, social.scope, social.enabled]);
  const meter = usageSummary(view.usage);
  const openData = useConnectOpenData({
    resume: view.findData
      ? { surface: 'chart', chartId: editor.chartId, request: view.findData.request }
      : undefined,
    save: () => editor.commandDeps.chart?.flush() ?? Promise.resolve(true),
    onReturn(resume) {
      if (
        resume.surface !== 'chart' ||
        resume.chartId !== editor.chartId ||
        session.view().findData
      )
        return;
      session.findData(resume.request);
      // Restoring a revision rebuilds its dataset summary from the open chart.
      const request = session.view().findData?.request;
      if (request) return { ...resume, request };
    },
    onConnected(resume) {
      if (
        resume?.surface === 'chart' &&
        resume.chartId === editor.chartId &&
        session.view().findData?.request === resume.request
      )
        session.resumeFindData();
    },
  });
  function disconnectOpenData() {
    void openData.disconnect().then((forgot) => {
      if (forgot) session.openDataDisconnected();
    });
  }
  const hidden = view.findData?.visibility === 'hidden';
  const active = hidden ? undefined : view.findData;
  const wasHidden = useRef(hidden);
  const focusReview = wasHidden.current && !hidden;
  useLayoutEffect(() => {
    wasHidden.current = hidden;
  }, [hidden]);
  const search = active?.request;

  const previousSearch = useRef(search);
  const cancelOpenData = openData.cancel;
  const clearOpenDataStatus = openData.clearStatus;
  const drafts = useAssistantDraft(
    pendingOwner,
    editor.chartId,
    signedOut,
    view.findData,
    editor.state.findDataRequest ?? editor.pendingSearch?.request,
    view.receipt?.request.source,
  );
  const [offer, setOffer] = useState<AssistantDraft>();
  const [stopFocus, setStopFocus] = useState(false);
  /** What a shortcut last filled in. Unedited, it isn't the author's text, so the next one replaces it. */
  const filled = useRef<string | undefined>(undefined);
  const { ordinary, setOrdinary: setDraft, sizeReview: reviewDraft } = drafts;
  const setReviewDraft = drafts.setSizeReview;
  const ordinaryDraft = ordinary.text;
  const lastDataRequest = useRef<string | undefined>(undefined);
  const canReviewSizes = editor.state.routeStep === 'publish' && editor.state.social.enabled;
  const sizeReview = reviewDraft !== undefined && canReviewSizes;
  const remaining = useRemainingRequest(view.receipt, drafts);
  const continuation = active || sizeReview ? undefined : remaining.active;
  const editingRequest = continuation || (!active && !sizeReview && remaining.changeData);
  const draft = drafts.blocked
    ? ''
    : active
      ? (active.draft ?? '')
      : sizeReview
        ? reviewDraft
        : editingRequest
          ? remaining.text
          : ordinaryDraft;
  // An edited OpenData follow-up is still the author's text after its source is replaced.
  const lastEntry = view.transcript.entries.at(-1);
  const previousEdit = useRef({ edit: drafts.continuation, lastEntry });
  useLayoutEffect(() => {
    const { edit, lastEntry: previous } = previousEdit.current;
    previousEdit.current = { edit: drafts.continuation, lastEntry };
    if (
      !edit?.text ||
      previous?.id === lastEntry?.id ||
      drafts.continuation ||
      drafts.blocked ||
      lastEntry?.role !== 'divider' ||
      !lastEntry.text.startsWith('Data changed:')
    )
      return;
    if (ordinaryDraft) setOffer({ text: edit.text });
    else setDraft({ text: edit.text });
  }, [drafts.continuation, drafts.blocked, lastEntry, ordinaryDraft, setDraft]);
  const [requestFocusKey, setRequestFocusKey] = useState<string>();
  const appliedRequestKey = useRef<string | null>(null);
  const request = editor.state.assistantRequest;
  const fill = useCallback(
    (next: AssistantDraft) => {
      filled.current = next.text;
      setDraft(next);
      setOffer(undefined);
    },
    [setDraft],
  );
  useEffect(() => {
    const key = request?.key ?? null;
    if (key === appliedRequestKey.current && !drafts.blocked) return;
    appliedRequestKey.current = key;
    if (!request || drafts.blocked) {
      setOffer(undefined);
      if (!drafts.blocked)
        setDraft((current) => (current.checks ? { ...current, checks: undefined } : current));
      return;
    }
    if (request.reviewSizes) {
      setReviewDraft((current) => current ?? request.text);
    } else if (request.text) {
      const written = ordinaryDraft && ordinaryDraft !== filled.current;
      if (written || active || editingRequest || sizeReview)
        setOffer({ text: request.text, checks: request.checks });
      else fill({ text: request.text, checks: request.checks });
    }
    setRequestFocusKey(request.key);
  }, [
    request,
    drafts.blocked,
    fill,
    ordinaryDraft,
    active,
    editingRequest,
    sizeReview,
    setDraft,
    setReviewDraft,
  ]);
  const filledFindRequest = useRef<object | null>(null);
  const waiting = active?.needs === 'send' ? active.request : undefined;
  useEffect(() => {
    if (!waiting) {
      filledFindRequest.current = null;
      return;
    }
    if (filledFindRequest.current === waiting) return;
    filledFindRequest.current = waiting;
    session.editReview(drafts.review ?? waiting.question);
    setRequestFocusKey(crypto.randomUUID());
  }, [waiting, session, drafts.review]);
  useLayoutEffect(() => {
    const previous = previousSearch.current;
    previousSearch.current = search;
    const another =
      previous && search
        ? previous.question !== search.question || previous.dataset !== search.dataset
        : !search && !hidden;
    if (another) lastDataRequest.current = undefined;
    if (!previous || previous === search) return;
    cancelOpenData();
    clearOpenDataStatus();
  }, [search, hidden, cancelOpenData, clearOpenDataStatus]);
  const [showSent, setShowSent] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const bottom = useStickToBottom({ initial: 'instant', resize: 'instant' });
  const connected = view.connection.state === 'connected' ? view.connection : undefined;
  const signIn = useFinishSignIn(session, Boolean(connected));
  const pendingConnection = view.restoring || signIn.finishing;
  const connection = useLoadingTransition(pendingConnection);
  const connecting = connection.visible;
  const stage = useLoadingStage(connecting);
  const hasTranscript = view.transcript.entries.length > 0;
  const [staleChange, setStaleChange] = useState<{
    replyId: string;
    changeIndex: number;
    reply: Extract<TranscriptEntry, { role: 'assistant' }>;
  }>();
  const currentStaleChange =
    staleChange && view.transcript.entries.includes(staleChange.reply) ? staleChange : undefined;
  // Change provider shows setup in place of the conversation until a new key connects or Cancel.
  // It holds while a new key is checked, since a failed check restores the old connection.
  const [changeFrom, setChangeFrom] = useState<KeyLine | undefined>();
  const changing =
    changeFrom !== undefined &&
    (connected?.key === changeFrom || view.connection.state === 'checking');
  const changeEnded =
    changeFrom !== undefined &&
    (view.connection.state === 'none' || (connected !== undefined && connected.key !== changeFrom));
  useEffect(() => {
    if (changeEnded) setChangeFrom(undefined);
  }, [changeEnded]);
  function startChange(from: KeyLine) {
    session.clearConnectError();
    setChangeFrom(from);
  }
  function cancelChange() {
    session.clearConnectError();
    setChangeFrom(undefined);
  }
  const draftLink = useDraftLink();
  const choosingDataset = !connecting && !active && draftLink !== undefined;
  const showingSetup = !connecting && !active && !choosingDataset && (!connected || changing);
  const showingComposer =
    !connecting && !changing && !choosingDataset && Boolean(connected || hasTranscript || active);
  const showingHistory = connecting && hasTranscript && !active && !changing;
  const showingChat = showingComposer && !active;
  const canSuggest = Boolean(
    connected && !view.readOnly && !active && editor.route.name === 'data' && editor.hasData,
  );
  const chartRequest =
    canSuggest && request?.text === NEXT_STEP_SUGGEST_REQUEST && draft.trim() === request.text;
  const blocked =
    !view.readOnly && connected && !connected.model
      ? 'Choose a model to send'
      : continuation && !destination(view.connection, view.organization)
        ? 'Reconnect and check the workspace settings before sending.'
        : undefined;
  const project = editor.state.history.present;
  const sourceColumns = useMemo(() => hasSourceColumns(project), [project]);
  const editingSize =
    editor.state.social.enabled &&
    editor.state.routeStep === 'visualize' &&
    editor.state.social.scope === 'size';
  const reviewingSizes = editingSize || sizeReview;
  const showingNextStep =
    !hidden &&
    !reviewingSizes &&
    showingChat &&
    connected &&
    !view.readOnly &&
    !view.candidates &&
    !view.receipt &&
    !view.transcript.entries.some((entry) => entry.role !== 'divider') &&
    editor.hasData &&
    sourceColumns;
  function suggestCharts(text: string, explore = false) {
    if (session.view().running) return;
    session.suggestCharts(text);
    if (!session.view().candidates?.running) return;
    setStopFocus(false);
    drafts.setSuggestion(text, !explore);
    if (!explore) {
      target.release();
      if (editingRequest) remaining.change('');
      else setDraft({ text: '' });
      setOffer(undefined);
    }
    setRequestFocusKey(crypto.randomUUID());
  }
  useEffect(() => {
    if (connected) markConnected();
  }, [connected]);
  const dispatch = editor.dispatch;
  useEffect(() => {
    const visible =
      isOpen && (showingSetup || Boolean(active && (active.needs || active.proposal || changing)));
    if (editor.state.assistantSetupVisible !== visible)
      dispatch({ type: 'assistantSetupVisibilityChanged', visible });
  }, [dispatch, isOpen, showingSetup, active, changing, editor.state.assistantSetupVisible]);
  useEffect(
    () => () => dispatch({ type: 'assistantSetupVisibilityChanged', visible: false }),
    [dispatch],
  );
  const target = useRequestTarget();
  const context = {
    reviewSizes: sizeReview,
    selected: target.selected,
    checks: sizeReview || editingRequest ? undefined : ordinary.checks,
    continuation: continuation
      ? { rows: continuation.rows, columns: continuation.columns, reworded: remaining.differs }
      : undefined,
    cohort: sizeReview || editingRequest ? undefined : ordinary.cohort,
    trend: sizeReview || editingRequest ? undefined : ordinary.trend,
  };
  const operation = chartRequest ? 'suggest' : pendingOperation(view);
  const disclose = (kind: RequestOperation, text = draft.trim()) =>
    requestDisclosure({ operation: kind, view, preview: session.preview(text, context, kind) });
  const failed = session.failedRequest();
  const last = view.transcript.entries.at(-1);
  function retry(replyId: string, options: RetryOptions) {
    session.retry(replyId, options);
    void bottom.scrollToBottom({ animation: 'instant' });
  }
  function editFailedRequest() {
    if (!failed) return;
    const { text, context } = failed;
    target.restore(context?.selected);
    if (context?.reviewSizes) setReviewDraft(text);
    else if (context?.continuation && view.receipt) {
      drafts.setContinuation({ id: view.receipt.request.source, text });
    } else {
      remaining.release();
      setDraft({ text, cohort: context?.cohort, trend: context?.trend, checks: context?.checks });
    }
    setRequestFocusKey(crypto.randomUUID());
  }
  function discardDraft() {
    if (active) return session.editReview('');
    target.release();
    if (sizeReview) setReviewDraft(undefined);
    else if (editingRequest && view.receipt?.sent) remaining.release();
    else changeText('');
  }
  function changeText(text: string) {
    if (active) session.editReview(text);
    else if (sizeReview) setReviewDraft(text);
    else if (editingRequest) remaining.change(text);
    else setDraft((current) => changeDraft(current, text));
  }
  function send() {
    if (chartRequest) return suggestCharts(draft);
    if (active) {
      lastDataRequest.current = draft;
      if (active.needs === 'send') session.sendFindData(draft);
      else session.reviseProposal(draft.trim());
    } else {
      setStopFocus(false);
      session.send(draft.trim(), context);
      if (session.view().transcript === view.transcript) return;
      target.release();
      if (!view.candidates) drafts.setSuggestion(undefined);
      setOffer(undefined);
      if (!sizeReview) {
        if (continuation) remaining.release();
        else if (remaining.changeData) remaining.change('');
        else setDraft({ text: '' });
      }
      if (sizeReview) setReviewDraft(undefined);
    }
    void bottom.scrollToBottom({ animation: 'instant' });
  }
  const openChange = useCallback(
    (replyId: string, changeIndex: number, change: ReplyChange) => {
      setStaleChange(undefined);
      const stale = () => {
        const reply = view.transcript.entries.find((entry) => entry.id === replyId);
        if (reply?.role === 'assistant') setStaleChange({ replyId, changeIndex, reply });
      };
      if (change.ref) {
        try {
          const part = partAfterHistory(parseRef(change.ref), editor.spec);
          if (!part && !PART_REMOVING_OPERATIONS.has(change.operation)) {
            stale();
            return;
          }
        } catch (cause) {
          if (!(cause instanceof Error)) throw cause;
          stale();
          return;
        }
      }
      editor.dispatch({
        type: 'changeMarked',
        change: {
          operation: change.operation,
          key: crypto.randomUUID(),
          replyId,
          changeIndex,
          ref: change.ref,
        },
      });
      const target = changeSection(change.operation, editor.spec);
      if (target?.route) editor.navigate(target.route);
    },
    [editor.dispatch, editor.navigate, editor.spec, view.transcript.entries],
  );
  return (
    <AssistantFrame
      panelRef={panelRef}
      onClose={onClose}
      status={
        connecting ? (
          <div {...stage} {...connection.props} className="loading-transition">
            <Working label="Connecting" />
          </div>
        ) : (
          connected &&
          !changing &&
          meter && (
            <output
              aria-live="off"
              aria-label="Usage this session"
              title={`Usage this session · ${meter}`}
              className="type-caption truncate text-muted"
            >
              {meter}
            </output>
          )
        )
      }
      onNewConversation={
        !connecting &&
        connected &&
        (hasTranscript || view.findData?.proposal) &&
        !changing &&
        !view.readOnly &&
        !view.running &&
        !view.findData?.running
          ? () => {
              session.newConversation();
              setRequestFocusKey(crypto.randomUUID());
            }
          : undefined
      }
      actions={
        !connecting &&
        connected &&
        !changing && (
          <ProviderMenu
            view={view}
            connected={connected}
            session={session}
            openData={
              active && openData.line
                ? { line: openData.line, disconnect: disconnectOpenData }
                : undefined
            }
            onChange={() => startChange(connected.key)}
          />
        )
      }
    >
      {view.findData?.proposal && <ReviewLeaveGuard session={session} chartId={editor.chartId} />}
      <DialogPresence>
        {view.findData?.replacement && <ReplaceReview session={session} />}
      </DialogPresence>
      {/* The setup card shows a failed attempt beside its button, so don't say it twice. */}
      {view.organization?.error &&
        !(showingSetup && view.organization.error === view.connectError) && (
          <Notice tone="danger" title={view.organization.error} />
        )}
      {connecting && !showingHistory && <AssistantPlaceholder leaving={!pendingConnection} />}
      {signIn.error && <Notice tone="danger" title={signIn.error} />}
      {(connecting || !active) && (
        <>
          {openData.error && <Notice tone="danger" title={openData.error} />}
          {openData.notice && <p className="type-body p-3 text-muted">{openData.notice}</p>}
          {openData.finishing ? (
            <p className="type-body p-3 text-muted">Finishing OpenData connection</p>
          ) : (
            openData.success && <p className="type-body p-3 text-muted">{openData.success}</p>
          )}
        </>
      )}
      {!connecting && active && (
        <FindDataPanel
          focusReview={focusReview}
          openData={openData}
          view={view}
          session={session}
          changing={changing}
          onDisconnect={disconnectOpenData}
          onModelChosen={() => setRequestFocusKey(crypto.randomUUID())}
          onRequest={(text) => {
            session.editReview(text ?? lastDataRequest.current ?? active?.request.question ?? '');
            setRequestFocusKey(crypto.randomUUID());
          }}
          onCancel={cancelChange}
          onSignInStart={signIn.clearError}
          onRememberError={signIn.setRememberError}
          save={() => editor.commandDeps.chart?.flush() ?? Promise.resolve(true)}
        />
      )}
      {editor.state.assistantUnreadable && !view.transcript.entries.length && (
        <Notice tone="warning" title="The saved conversation could not be read.">
          You can start a new one, which replaces it.
        </Notice>
      )}
      {choosingDataset && <DatasetChoice href={draftLink} />}
      {showingSetup && (
        // Above a kept conversation, setup takes only the room it needs and the conversation the rest.
        <div
          className={
            showingChat
              ? 'max-h-[60%] shrink-0 overflow-auto border-b border-line'
              : 'min-h-0 flex-1 overflow-auto'
          }
        >
          <SetupCard
            intro={changing ? 'change' : connectedBefore() || hasTranscript ? 'reconnect' : 'first'}
            onCancel={cancelChange}
            onSignInStart={signIn.clearError}
            onRememberError={signIn.setRememberError}
            view={view}
            session={session}
            save={() => editor.commandDeps.chart?.flush() ?? Promise.resolve(true)}
          />
        </div>
      )}
      {showingChat && !view.readOnly && !sizeReview && (
        <RequestRecovery
          brief={drafts.suggestion ?? view.candidates?.request}
          current={draft}
          focusAfterStop={stopFocus}
          disabled={view.running}
          onClear={!view.candidates ? () => drafts.setSuggestion(undefined) : undefined}
          onEdit={(text) => {
            target.release();
            if (editingRequest) remaining.change(text);
            else setDraft({ text });
            setRequestFocusKey(crypto.randomUUID());
          }}
        />
      )}
      {!connecting &&
        !changing &&
        !active &&
        Boolean(view.candidates) &&
        !view.readOnly &&
        editor.route.name === 'data' &&
        editor.hasData && (
          <LazySurface
            load={loadNewChartSuggest}
            props={{
              view,
              session,
              onPicked: () => setRequestFocusKey(crypto.randomUUID()),
              onClear: () => {
                drafts.setSuggestion(drafts.suggestion ?? view.candidates?.request, false);
                setRequestFocusKey(crypto.randomUUID());
              },
            }}
            fallback={<Loading className="p-3" label="Loading chart suggestions" layout="text" />}
          />
        )}
      {showingNextStep && (
        <NextStep
          suggesting={chartRequest}
          project={editor.state.history.present}
          rows={view.sendRows}
          onSuggest={canSuggest ? () => suggestCharts(NEXT_STEP_SUGGEST_REQUEST, true) : undefined}
          blocked={blocked}
          running={view.running || !!view.findData?.running}
          onChoose={() => editor.navigate({ name: 'visualize', tab: 'chart-type' })}
          onRequest={(text, cohort, trend) => {
            if (draft && draft !== filled.current) setOffer({ text, cohort, trend });
            else fill({ text, cohort, trend });
            setRequestFocusKey(crypto.randomUUID());
          }}
        />
      )}
      {(showingChat || showingHistory) && (
        <Conversation
          // A replaced transcript mounts fresh, so its entries show at once instead of fading in.
          key={view.recordVersion}
          recovery={
            showingChat &&
            !view.readOnly &&
            !sizeReview &&
            failed &&
            (!failed.context?.reviewSizes || canReviewSizes) && (
              <RequestRecovery
                failed={failed.text}
                current={draft}
                disabled={view.running}
                onEdit={editFailedRequest}
              >
                {connected?.model && last?.role === 'assistant' && last.status === 'stopped' && (
                  <RetryButtons
                    onRetry={(options) => retry(last.id, options)}
                    undoable={view.undoReplyId === last.id}
                  />
                )}
              </RequestRecovery>
            )
          }
          entries={view.transcript.entries}
          comparisons={view.comparisons}
          bottom={bottom}
          undoReplyId={connecting || view.readOnly ? undefined : view.undoReplyId}
          continueReplyId={view.readOnly ? undefined : view.continueReplyId}
          status={view.replyStatus}
          proposedEdit={view.proposedEdit}
          onResolveEdit={view.readOnly ? undefined : session.resolveProposedEdit}
          onUndo={session.undo}
          onRedo={session.redo}
          onContinue={
            !connecting && connected?.model && !view.readOnly && !view.running
              ? () => {
                  session.continueReply();
                  void bottom.scrollToBottom({ animation: 'instant' });
                }
              : undefined
          }
          onRetry={connecting || !connected || view.readOnly ? undefined : retry}
          rows={{
            restriction: view.rowRestriction,
            provider: connected ? PROVIDERS[connected.key.provider].label : undefined,
          }}
          onKeepRowsOff={view.readOnly ? undefined : session.keepRowsOff}
          onChange={openChange}
          markedChange={editor.state.markedChange ?? undefined}
          staleChange={currentStaleChange}
          progress={view.progress}
          activity={view.activity}
        />
      )}
      {!connecting && !changing && !active && view.suggestions && (
        <div className="flex flex-col gap-2 px-3 py-2">
          {view.suggestions.options.map((option, index) => (
            <div key={`${index}:${option}`} className="flex items-start gap-2">
              <p className="type-body flex-1 text-ink">{option}</p>
              {view.suggestions?.field && (
                <Button
                  isDisabled={view.readOnly || view.running}
                  onPress={() => session.applySuggestion(option)}
                >
                  Use this
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {showingChat && connected && reviewingSizes && (
        <div className="shrink-0 px-3 pb-3">
          {sizeReview && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
              <span className="type-caption text-muted">Reviewing selected sizes</span>
              <Button
                variant="text"
                onPress={() => {
                  target.release();
                  setReviewDraft(undefined);
                  setRequestFocusKey(crypto.randomUUID());
                }}
              >
                {ordinaryDraft ? 'Back to draft' : 'Cancel review'}
              </Button>
            </div>
          )}
          {editingSize && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
              <span className="type-caption text-muted">Editing this size only</span>
              <Button
                variant="text"
                isDisabled={view.running || view.readOnly}
                onPress={() =>
                  dispatch({ type: 'socialChanged', change: { scope: 'global', proof: false } })
                }
              >
                Edit shared chart
              </Button>
            </div>
          )}
          <ImagePermission
            value={view.sendImages}
            blocked={view.imageRestriction}
            disabled={view.readOnly}
            onChange={session.setSendImages}
          />
        </div>
      )}
      {showingChat && !reviewingSizes && editor.hasData && (
        <CompareValues
          project={project}
          disabled={view.running || view.readOnly}
          onCompare={session.compare}
        />
      )}
      {hidden && view.findData && !changing && !connecting && (
        <ReviewResult search={view.findData} session={session} />
      )}
      {view.receipt && !active && !changing && !connecting && !sizeReview && (
        <ImportReceipt
          receipt={view.receipt}
          draft={remaining}
          disabled={view.readOnly || view.running}
          onClear={session.clearContinuation}
          onEdit={() => {
            if (!continuation) remaining.select(false);
            setRequestFocusKey(crypto.randomUUID());
          }}
          onChoose={() => {
            session.clearContinuation();
            editor.navigate({ name: 'visualize', tab: 'chart-type' });
          }}
          onChangeData={() => {
            remaining.select(true);
            setRequestFocusKey(crypto.randomUUID());
          }}
        />
      )}
      {drafts.warning && (
        <Notice
          tone="warning"
          title="This draft is only in memory. Reloading or closing this tab will discard it."
        />
      )}
      {showingComposer && !view.readOnly && offer && !active && (
        <div className="type-body mx-3 mb-1 flex flex-wrap gap-2">
          <p className="max-h-16 w-full overflow-auto wrap-anywhere">{offer.text}</p>
          <Button
            onPress={() => {
              if (editingRequest) remaining.change(offer.text);
              else if (sizeReview) setReviewDraft(offer.text);
              else fill(offer);
              setOffer(undefined);
              setRequestFocusKey(crypto.randomUUID());
            }}
          >
            Use suggestion
          </Button>
        </div>
      )}
      {showingComposer && (
        <Composer
          panelRef={panelRef}
          connected={connected}
          onModel={session.chooseModel}
          requestKey={isOpen ? requestFocusKey : undefined}
          value={draft}
          selected={target.label}
          missingNote={target.missingNote}
          onRemoveSelected={target.remove}
          onChange={changeText}
          onDiscard={discardDraft}
          placeholder={
            active
              ? active.proposal
                ? 'Change something'
                : 'Describe the data you need'
              : undefined
          }
          onSuggest={canSuggest ? () => suggestCharts(draft) : undefined}
          blocked={blocked}
          disabled={
            drafts.blocked ||
            drafts.paused ||
            !connected ||
            view.readOnly ||
            Boolean(active?.needs && !waiting)
          }
          running={view.running || !!view.findData?.running}
          refocusAfterRun={!view.findData && !view.candidates}
          disclosure={requestDisclosure({ operation, view })}
          openData={!continuation && chatMode(project) === 'opendata-edit'}
          sendRows={view.sendRows}
          rowRestriction={view.rowRestriction}
          imageRestriction={view.imageRestriction}
          onSend={send}
          onStop={() => {
            setStopFocus(Boolean(view.candidates?.running));
            session.stop();
          }}
          rowSharing={view.rowSharing}
          onRows={session.setSendRows}
          onRowDefault={session.setRowDefault}
          onConfirmRows={session.confirmRows}
          sendImages={showingChat && view.sendImages}
          onImages={showingChat ? session.setSendImages : undefined}
          onPreview={() => setShowSent(true)}
        />
      )}

      <DialogPresence>
        {showSent && (
          <SentDialog
            disclosure={disclose(operation)}
            suggestion={canSuggest && operation !== 'suggest' ? disclose('suggest') : undefined}
            nextStep={
              showingNextStep && canSuggest && (chartRequest || tableOf(project.spec))
                ? disclose('suggest', NEXT_STEP_SUGGEST_REQUEST)
                : undefined
            }
            onClose={() => setShowSent(false)}
          />
        )}
      </DialogPresence>
    </AssistantFrame>
  );
}
