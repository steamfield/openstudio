/** Composes the assistant's connection, transcript, request and provider controls. */

import { PROVIDERS } from '@openstudio/assistant/providers';
import type { ReplyChange, TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { formatRef, parseRef, refLabel } from '@openstudio/core/chart-ref';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStickToBottom } from 'use-stick-to-bottom';
import { LazySurface } from '../app/LazySurface';
import { changeSection } from '../editor/change-section';
import { useEditor } from '../editor/EditorProvider';
import { useLayoutPrefs, writeLayout } from '../editor/state/browser-settings';
import { partAfterHistory } from '../editor/state/selection';
import { hasSourceColumns } from '../editor/state/source-data';
import { useConnectOpenData } from '../opendata/useConnectOpenData';
import { Button, Menu, Notice, Working } from '../ui';
import { Composer } from './Composer';
import { Conversation } from './Conversation';
import { NEXT_STEP_SUGGEST_REQUEST } from './chart-request';
import { connectedBefore, markConnected } from './connected-before';
import { FindDataPanel } from './FindDataPanel';
import type { KeyLine } from './keys/vault';
import { NextStep } from './NextStep';
import { chatMode } from './open-data-revision';
import { ProviderMenu } from './ProviderMenu';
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
  const meter = usageSummary(view.usage);
  const openData = useConnectOpenData({
    resume: view.findData
      ? { surface: 'chart', chartId: editor.chartId, request: view.findData.request }
      : undefined,
    save: () => editor.commandDeps.chart?.flush() ?? Promise.resolve(true),
    onReturn(resume) {
      if (resume.surface === 'chart' && resume.chartId === editor.chartId)
        session.findData(resume.request);
    },
    onConnected(resume) {
      if (resume?.surface === 'chart' && resume.chartId === editor.chartId)
        session.findData(resume.request);
    },
  });
  const [openDataDisconnected, setOpenDataDisconnected] = useState(false);
  function disconnectOpenData() {
    void openData.disconnect().then((forgot) => {
      if (forgot && session.view().findData) {
        session.stop();
        setOpenDataDisconnected(true);
      }
    });
  }
  useEffect(() => {
    if (openDataDisconnected && !view.running) {
      setOpenDataDisconnected(false);
      if (view.findData) session.findData(view.findData.request);
    }
  }, [openDataDisconnected, view.running, view.findData, session]);
  const findingData = Boolean(view.findData);
  const wasFindingData = useRef(findingData);
  const clearOpenDataStatus = openData.clearStatus;
  const [ordinaryDraft, setDraft] = useState('');
  const lastDataRequest = useRef<string | undefined>(undefined);
  // A size review is a separate request. Keep any half-written chart request and its checks.
  const [reviewDraft, setReviewDraft] = useState<string>();
  const sizeReview =
    reviewDraft !== undefined &&
    editor.state.routeStep === 'publish' &&
    editor.state.social.enabled;
  const draft = sizeReview ? reviewDraft : ordinaryDraft;
  const [checks, setChecks] = useState<string[]>();
  const [requestFocusKey, setRequestFocusKey] = useState<string>();
  const appliedRequestKey = useRef<string | null>(null);
  const request = editor.state.assistantRequest;
  useEffect(() => {
    const key = request?.key ?? null;
    if (key === appliedRequestKey.current) return;
    appliedRequestKey.current = key;
    if (request?.reviewSizes) {
      setReviewDraft(request.text);
      setRequestFocusKey(request.key);
      return;
    }
    setReviewDraft(undefined);
    setChecks(request?.checks);
    if (request) {
      // Empty requests open and focus the panel. Leaving Find data clears its draft below.
      if (request.text === NEXT_STEP_SUGGEST_REQUEST)
        setDraft((current) => current || request.text);
      else if (request.text) setDraft(request.text);
      setRequestFocusKey(request.key);
    }
  }, [request]);
  const filledFindRequest = useRef<object | null>(null);
  const waiting = view.findData?.needs === 'send' ? view.findData.request : undefined;
  useEffect(() => {
    if (!waiting) {
      filledFindRequest.current = null;
      return;
    }
    if (filledFindRequest.current === waiting) return;
    filledFindRequest.current = waiting;
    setDraft(waiting.question);
    setChecks(undefined);
    setReviewDraft(undefined);
    setRequestFocusKey(crypto.randomUUID());
  }, [waiting]);
  useEffect(() => {
    if (wasFindingData.current && !findingData) {
      clearOpenDataStatus();
      setDraft('');
      setChecks(undefined);
      setReviewDraft(undefined);
      lastDataRequest.current = undefined;
    }
    wasFindingData.current = findingData;
  }, [findingData, clearOpenDataStatus]);
  const [showSent, setShowSent] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const otherSide = useLayoutPrefs().assistantSide === 'left' ? 'right' : 'left';
  const bottom = useStickToBottom({ initial: 'instant', resize: 'instant' });
  const connected = view.connection.state === 'connected' ? view.connection : undefined;
  const signIn = useFinishSignIn(session, Boolean(connected));
  const connecting = view.restoring || signIn.finishing;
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
  const showingSetup = !connecting && !view.findData && (!connected || changing);
  const showingComposer =
    !connecting && !changing && Boolean(connected || hasTranscript || view.findData);
  const showingChat = showingComposer && !view.findData;
  const canSuggest = Boolean(
    connected && !view.readOnly && !view.findData && editor.route.name === 'data' && editor.hasData,
  );
  const chartRequest =
    canSuggest && request?.text === NEXT_STEP_SUGGEST_REQUEST && draft.trim() === request.text;
  const blocked =
    !view.readOnly && connected && !connected.model ? 'Choose a model to send' : undefined;
  const project = editor.state.history.present;
  const sourceColumns = useMemo(() => hasSourceColumns(project), [project]);
  const editingSize =
    editor.state.social.enabled &&
    editor.state.routeStep === 'visualize' &&
    editor.state.social.scope === 'size';
  const reviewingSizes = editingSize || sizeReview;
  const showingNextStep =
    !reviewingSizes &&
    showingChat &&
    connected &&
    !view.readOnly &&
    !view.candidates &&
    !hasTranscript &&
    editor.hasData &&
    sourceColumns;
  function suggestCharts(text: string) {
    session.suggestCharts(text);
    setDraft('');
    setChecks(undefined);
    setReviewDraft(undefined);
    setRequestFocusKey(crypto.randomUUID());
  }
  useEffect(() => {
    if (connected) markConnected();
  }, [connected]);
  const dispatch = editor.dispatch;
  useEffect(() => {
    const visible =
      isOpen &&
      (showingSetup ||
        Boolean(view.findData && (view.findData.needs || view.findData.proposal || changing)));
    if (editor.state.assistantSetupVisible !== visible)
      dispatch({ type: 'assistantSetupVisibilityChanged', visible });
  }, [dispatch, isOpen, showingSetup, view.findData, changing, editor.state.assistantSetupVisible]);
  useEffect(
    () => () => dispatch({ type: 'assistantSetupVisibilityChanged', visible: false }),
    [dispatch],
  );
  const context = {
    reviewSizes: sizeReview,
    selected: editor.state.selectedPart ? formatRef(editor.state.selectedPart) : undefined,
    checks: sizeReview ? undefined : checks,
  };
  function send() {
    if (chartRequest) return suggestCharts(draft.trim());
    if (view.findData) lastDataRequest.current = draft;
    if (view.findData?.needs === 'send') session.sendFindData(draft);
    else if (view.findData) session.reviseProposal(draft.trim());
    else session.send(draft.trim(), context);
    if (!sizeReview) {
      setDraft('');
      setChecks(undefined);
    }
    setReviewDraft(undefined);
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
    <section
      ref={panelRef}
      aria-label="Assistant"
      className="flex h-full min-h-0 flex-col bg-canvas"
    >
      <header className="flex min-h-10 items-center gap-2 border-b border-line pr-1 pl-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
          <h2 className="type-body-strong text-ink">Assistant</h2>
          {connected && !changing && meter && (
            <output
              aria-live="off"
              aria-label="Conversation usage"
              className="type-caption wrap-anywhere text-muted"
            >
              {meter}
            </output>
          )}
        </div>
        <Menu
          label="Assistant options"
          trigger={<Button variant="ghost" icon="overflow" aria-label="Assistant options" />}
          sections={[
            {
              id: 'dock',
              items: [
                {
                  id: 'side',
                  label: `Move to the ${otherSide}`,
                  onAction: () => writeLayout({ assistantSide: otherSide }),
                },
              ],
            },
            ...(connected && hasTranscript && !changing && !view.readOnly && !view.running
              ? [
                  {
                    id: 'conversation',
                    items: [
                      {
                        id: 'new-conversation',
                        label: 'New conversation',
                        onAction: () => {
                          session.newConversation();
                          setRequestFocusKey(crypto.randomUUID());
                        },
                      },
                    ],
                  },
                ]
              : []),
          ]}
        />
        {connected && !changing && (
          <ProviderMenu
            view={view}
            connected={connected}
            session={session}
            openData={
              view.findData && openData.line
                ? { line: openData.line, disconnect: disconnectOpenData }
                : undefined
            }
            onChange={() => startChange(connected.key)}
          />
        )}
        <Button variant="ghost" icon="close" aria-label="Close the assistant" onPress={onClose} />
      </header>
      {view.organization?.error && <Notice tone="danger" title={view.organization.error} />}
      {connecting && <p className="type-caption p-3 text-muted">Connecting</p>}
      {signIn.error && <Notice tone="danger" title={signIn.error} />}
      {(connecting || !view.findData) && (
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
      {!connecting && view.findData && (
        <FindDataPanel
          openData={openData}
          view={view}
          session={session}
          changing={changing}
          onDisconnect={disconnectOpenData}
          onModelChosen={() => setRequestFocusKey(crypto.randomUUID())}
          onRequest={(text) => {
            setDraft(text ?? lastDataRequest.current ?? view.findData?.request.question ?? '');
            setRequestFocusKey(crypto.randomUUID());
          }}
          onCancel={cancelChange}
          onSignInStart={signIn.clearError}
          onRememberError={signIn.setRememberError}
          save={() => editor.commandDeps.chart?.flush() ?? Promise.resolve(true)}
        />
      )}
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
      {!connecting &&
        !changing &&
        !view.findData &&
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
              onClear: () => setRequestFocusKey(crypto.randomUUID()),
            }}
            fallback={
              <div className="p-3">
                <Working label="Loading" />
              </div>
            }
          />
        )}
      {showingNextStep && (
        <NextStep
          suggesting={chartRequest}
          project={editor.state.history.present}
          rows={view.sendRows}
          onSuggest={canSuggest ? () => suggestCharts(NEXT_STEP_SUGGEST_REQUEST) : undefined}
          blocked={blocked}
          running={view.running}
          onChoose={() => editor.navigate({ name: 'visualize', tab: 'chart-type' })}
          onRequest={(text) => {
            setDraft(text);
            setRequestFocusKey(crypto.randomUUID());
          }}
        />
      )}
      {showingChat && (
        <Conversation
          // A replaced transcript mounts fresh, so its entries show at once instead of fading in.
          key={view.recordVersion}
          entries={view.transcript.entries}
          bottom={bottom}
          undoReplyId={view.readOnly ? undefined : view.undoReplyId}
          continueReplyId={view.readOnly ? undefined : view.continueReplyId}
          onUndo={session.undo}
          onContinue={
            connected?.model && !view.readOnly && !view.running
              ? () => {
                  session.send('Continue', { selected: context.selected });
                  void bottom.scrollToBottom({ animation: 'instant' });
                }
              : undefined
          }
          onRetry={
            !connected || view.readOnly
              ? undefined
              : (replyId, undo) => {
                  session.retry(replyId, { undo });
                  void bottom.scrollToBottom({ animation: 'instant' });
                }
          }
          onChange={openChange}
          markedChange={editor.state.markedChange ?? undefined}
          staleChange={currentStaleChange}
          progress={view.progress}
          activity={view.activity}
        />
      )}
      {!connecting && !changing && !view.findData && view.suggestions && (
        <div className="flex flex-col gap-2 px-3 py-2">
          {view.suggestions.options.map((option, index) => (
            <div key={`${index}:${option}`} className="flex items-start gap-2">
              <p className="type-body flex-1 text-ink">{option}</p>
              <Button
                isDisabled={view.readOnly || view.running}
                onPress={() => session.applySuggestion(option)}
              >
                Use this
              </Button>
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
      {showingComposer && (
        <Composer
          panelRef={panelRef}
          connected={connected}
          onModel={session.chooseModel}
          requestKey={isOpen ? requestFocusKey : undefined}
          value={draft}
          selected={
            editor.state.selectedPart
              ? refLabel(editor.state.selectedPart, editor.state.history.present)
              : undefined
          }
          onChange={sizeReview ? setReviewDraft : setDraft}
          placeholder={
            view.findData
              ? view.findData.proposal
                ? 'Change something'
                : 'Describe the data you need'
              : undefined
          }
          onSuggest={canSuggest ? () => suggestCharts(draft.trim()) : undefined}
          blocked={blocked}
          disabled={!connected || view.readOnly || Boolean(view.findData?.needs && !waiting)}
          running={view.running}
          refocusAfterRun={!findingData && !view.candidates}
          openData={chatMode(project) === 'opendata-edit'}
          sendRows={view.sendRows}
          rowsBlocked={view.organization?.rows === false}
          imageRestriction={view.imageRestriction}
          onSend={send}
          onStop={session.stop}
          onRows={session.setSendRows}
          sendImages={showingChat && view.sendImages}
          onImages={showingChat ? session.setSendImages : undefined}
          onPreview={() => setShowSent(true)}
        />
      )}

      {showSent && (
        <SentDialog
          preview={session.preview(draft.trim(), context)}
          provider={connected ? PROVIDERS[connected.key.provider].label : undefined}
          onClose={() => setShowSent(false)}
        />
      )}
    </section>
  );
}
