/** Composes the assistant's connection, transcript, request and provider controls. */

import { PROVIDERS } from '@openstudio/assistant/providers';
import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { formatRef, parseRef, refLabel } from '@openstudio/core/chart-ref';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStickToBottom } from 'use-stick-to-bottom';
import { LazySurface } from '../app/LazySurface';
import { useEditor } from '../editor/EditorProvider';
import { useLayoutPrefs, writeLayout } from '../editor/state/browser-settings';
import { useConnectOpenData } from '../opendata/useConnectOpenData';
import { changeSection } from '../steps/visualize/change-section';
import { Button, Field, Menu, Notice, TextField } from '../ui';
import { Composer } from './Composer';
import { Conversation } from './Conversation';
import { connectedBefore, markConnected } from './connected-before';
import { FindDataPanel } from './FindDataPanel';
import { useKeyPresent } from './key-present';
import type { KeyLine } from './keys/vault';
import { ModelPicker } from './ModelPicker';
import { SentDialog } from './SentDialog';
import { SetupCard } from './SetupCard';
import { useAssistant } from './useAssistant';
import { useRevealChanges } from './useRevealChanges';
import { useFinishSignIn } from './useSignIn';

const loadNewChartSuggest = () => import('./NewChartSuggest');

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
  const { view, session } = useAssistant();
  useRevealChanges(view.transcript.entries, isOpen && inspectorShown);
  const keyPresent = useKeyPresent();
  const editor = useEditor();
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
  const findingData = Boolean(view.findData);
  const wasFindingData = useRef(findingData);
  const clearOpenDataStatus = openData.clearStatus;
  useEffect(() => {
    if (wasFindingData.current && !findingData) clearOpenDataStatus();
    wasFindingData.current = findingData;
  }, [findingData, clearOpenDataStatus]);
  const [draft, setDraft] = useState('');
  const [requestFocusKey, setRequestFocusKey] = useState<string>();
  const [checks, setChecks] = useState<string[]>();
  const appliedRequestKey = useRef<string | null>(null);
  const request = editor.state.assistantRequest;
  useEffect(() => {
    const key = request?.key ?? null;
    if (key === appliedRequestKey.current) return;
    appliedRequestKey.current = key;
    setChecks(request?.checks);
    if (request) {
      setDraft(request.text);
      setRequestFocusKey(request.key);
    }
  }, [request]);
  const [showSent, setShowSent] = useState(false);
  // The kind of the run going or last ended, fixed when it starts (a suggestion's own flag
  // clears a render before `running` does). Read while rendering the end of a run.
  const lastRun = useRef<{
    running: boolean;
    kind: 'reply' | 'suggestion' | 'findData' | null;
  }>({
    running: false,
    kind: null,
  });
  if (view.running && !lastRun.current.running)
    lastRun.current.kind = view.candidates?.running
      ? 'suggestion'
      : view.findData?.running
        ? 'findData'
        : 'reply';
  lastRun.current.running = view.running;
  const panelRef = useRef<HTMLElement>(null);
  const focusCandidates = useRef(false);
  useEffect(() => {
    if (!focusCandidates.current || !view.candidates) return;
    const panel = panelRef.current;
    if (!panel) return;
    const focus = () => {
      const group = panel.querySelector<HTMLElement>('[aria-label="Suggested charts"]');
      if (!group) return;
      group.tabIndex = -1;
      group.focus();
      focusCandidates.current = false;
    };
    const observer = new MutationObserver(focus);
    observer.observe(panel, { childList: true, subtree: true });
    focus();
    return () => observer.disconnect();
  }, [view.candidates]);
  const otherSide = useLayoutPrefs().assistantSide === 'left' ? 'right' : 'left';
  const bottom = useStickToBottom({ initial: 'instant', resize: 'instant' });
  const connected = view.connection.state === 'connected' ? view.connection : undefined;
  const signIn = useFinishSignIn(session, Boolean(connected));
  const connecting = view.restoring || signIn.finishing;
  const hasTranscript = view.transcript.entries.length > 0;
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
  const showingChat = !connecting && !changing && !view.findData && (connected || hasTranscript);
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
    selected: editor.state.selectedPart ? formatRef(editor.state.selectedPart) : undefined,
    checks,
  };
  function send() {
    session.send(draft.trim(), context);
    setDraft('');
    setChecks(undefined);
    void bottom.scrollToBottom({ animation: 'instant' });
  }
  const openChange = useCallback(
    (replyId: string, changeIndex: number, change: ReplyChange) => {
      if (change.ref) {
        try {
          parseRef(change.ref);
        } catch (cause) {
          if (!(cause instanceof Error)) throw cause;
          editor.dispatch({
            type: 'noticeShown',
            message: 'This change no longer identifies a chart part.',
          });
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
    [editor.dispatch, editor.navigate, editor.spec],
  );
  return (
    <section
      ref={panelRef}
      aria-label="Assistant"
      className="flex h-full min-h-0 flex-col bg-canvas"
    >
      <header className="flex min-h-10 items-center gap-2 border-b border-line pr-1 pl-3">
        <h2 className="type-body-strong flex-1 text-ink">Assistant</h2>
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
            ...(connected && !changing && !view.readOnly && !view.running
              ? [
                  {
                    id: 'connection',
                    items: [
                      {
                        id: 'change-provider',
                        label: 'Change provider',
                        onAction: () => startChange(connected.key),
                      },
                    ],
                  },
                ]
              : []),
          ]}
        />
        <Button variant="ghost" icon="close" aria-label="Close the assistant" onPress={onClose} />
      </header>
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
          onCancel={cancelChange}
          onSignInStart={signIn.clearError}
          onRememberError={signIn.setRememberError}
          save={() => editor.commandDeps.chart?.flush() ?? Promise.resolve(true)}
          onUsed={() => {
            focusCandidates.current = true;
          }}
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
        (keyPresent || Boolean(view.candidates)) &&
        !view.readOnly &&
        editor.route.name === 'data' &&
        editor.hasData && (
          <LazySurface
            load={loadNewChartSuggest}
            props={{ view, session, onPicked: () => setRequestFocusKey(crypto.randomUUID()) }}
            fallback={<p className="type-caption p-3 text-muted">Loading</p>}
          />
        )}
      {showingChat && (
        <Conversation
          // A replaced transcript mounts fresh, so its entries show at once instead of fading in.
          key={view.recordVersion}
          entries={view.transcript.entries}
          bottom={bottom}
          undoReplyId={view.readOnly ? undefined : view.undoReplyId}
          onUndo={session.undo}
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
          progress={view.progress}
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
      {showingChat && (
        <Composer
          panelRef={panelRef}
          requestKey={isOpen ? requestFocusKey : undefined}
          value={draft}
          selected={
            editor.state.selectedPart
              ? refLabel(editor.state.selectedPart, editor.state.history.present)
              : undefined
          }
          onChange={setDraft}
          disabled={!connected || view.readOnly}
          running={view.running}
          refocusAfterRun={lastRun.current.kind === 'reply'}
          sendRows={view.sendRows}
          onSend={send}
          onStop={session.stop}
          onRows={session.setSendRows}
          onPreview={() => setShowSent(true)}
        />
      )}
      {!connecting && connected && !changing && (
        <footer className="flex flex-col gap-1 border-t border-line px-3 py-2">
          {connected.key.provider === 'custom' ? (
            <CustomModel
              key={connected.model}
              model={connected.model}
              onChoose={session.chooseModel}
              disabled={view.readOnly || view.running}
            />
          ) : (
            <ModelPicker
              models={connected.models}
              value={connected.model}
              onChange={session.chooseModel}
              isDisabled={view.readOnly || view.running}
              suggestedOrder={PROVIDERS[connected.key.provider].suggestedModels}
            />
          )}
          {view.costUsd !== undefined && (
            <p className="type-caption text-muted">This conversation: ${view.costUsd.toFixed(3)}</p>
          )}
          <div className="flex items-center gap-2">
            <p className="type-caption flex-1 text-muted">
              {PROVIDERS[connected.key.provider].label}
              {connected.key.label ? ` key ${connected.key.label}` : ''},{' '}
              {connected.key.remembered ? 'remembered on this device' : 'this tab only'}
            </p>
            <Button variant="text" onPress={() => void session.forget()} isDisabled={view.readOnly}>
              Forget key
            </Button>
          </div>
        </footer>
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

/** Commits an endpoint model on blur so typing does not start a conversation per keystroke. */
function CustomModel({
  model,
  onChoose,
  disabled,
}: {
  model: string;
  onChoose(model: string): void;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState(model);
  return (
    <Field label="Model" layout="stack" help="Untested. The model must support tool calls.">
      <TextField
        label="Model"
        value={draft}
        onChange={setDraft}
        isDisabled={disabled}
        onBlur={() => {
          if (draft.trim()) onChoose(draft.trim());
          else setDraft(model);
        }}
      />
    </Field>
  );
}
