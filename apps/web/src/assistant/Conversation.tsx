/** Renders transcript entries in reading order and follows replies until the reader scrolls away. */

import type { Comparison } from '@openstudio/core/assistant/compare';
import type { ReplyChange, TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { refLabel } from '@openstudio/core/chart-ref';
import { memo, type ReactNode, useRef, useState } from 'react';
import type { useStickToBottom } from 'use-stick-to-bottom';
import { useEditor } from '../editor/EditorProvider';
import { optionalChartRef } from '../shared/optional-chart-ref';
import { Button, classes, Disclosure, Notice } from '../ui';
import { UNEXPECTED_STOP_COPY } from './assistant-copy';
import type { RetryOptions } from './assistant-session';
import { ComparisonResult } from './ComparisonResult';
import { ColorReview } from './ProposedEdit';
import type { ProposedEdit } from './proposed-edit';
import { ReplyActivity } from './ReplyActivity';
import { ReplyChanges } from './ReplyChanges';
import { ReplyText } from './ReplyText';
import { RowsNeeded } from './RowsNeeded';
import type { Activity } from './reply-activity';
import type { ReplyStatus } from './reply-status';

/** Inputs to the transcript log, with undo availability decided by the session. */
export interface ConversationProps {
  entries: TranscriptEntry[];
  recovery?: ReactNode;
  /** Comparisons this tab calculated, by reply. */
  comparisons?: ReadonlyMap<string, Comparison>;
  undoReplyId?: string;
  continueReplyId?: string;
  /** What is true of each reply's edits now. */
  status?: ReadonlyMap<string, ReplyStatus>;
  proposedEdit?: ProposedEdit;
  /** Applies or cancels the waiting edit; absent when this tab can't edit. */
  onResolveEdit?(apply: boolean): void;
  onUndo(id: string): void;
  onRedo(id: string): void;
  /** Sends Continue with the ended reply’s context; absent when sending is unavailable. */
  onContinue?(): void;
  /** Sends a reply's request again, after undoing its changes when `undo` is true. Absent when read-only. */
  onRetry?(id: string, options: RetryOptions): void;
  /** Where shared rows would go, and whether the workspace withholds them. */
  rows: { restriction?: string; provider?: string };
  onKeepRowsOff?(id: string): void;
  onChange(replyId: string, index: number, change: ReplyChange): void;
  markedChange?: { replyId: string; changeIndex: number };
  staleChange?: { replyId: string; changeIndex: number };
  /** The running reply's status line. */
  progress?: string;
  activity?: Activity;
  bottom: ReturnType<typeof useStickToBottom>;
}

type AssistantEntry = Extract<TranscriptEntry, { role: 'assistant' }>;

function answerText(entry: AssistantEntry) {
  if (entry.text.trim() || entry.status === 'running' || !entry.changes.length) return entry.text;
  return entry.changes.length === 1
    ? 'Changed 1 setting.'
    : `Changed ${entry.changes.length} settings.`;
}

/** Retries with the changes kept, or undone when the reply still owns the next Undo. */
export function RetryButtons({
  onRetry,
  undoable,
}: {
  onRetry(options: RetryOptions): void;
  undoable: boolean;
}) {
  return (
    <>
      <Button onPress={() => onRetry({})}>Try again</Button>
      {undoable && <Button onPress={() => onRetry({ undo: true })}>Undo and try again</Button>}
    </>
  );
}

/** The ending's sentence, what was kept, the exact message and, when it may help, a retry. */
function EndingNotice({
  entry,
  undoable,
  onRetry,
}: {
  entry: AssistantEntry;
  undoable: boolean;
  onRetry?: (options: RetryOptions) => void;
}) {
  if (!entry.error || entry.status === 'stopped') return null;
  // These endings carry a short title and body in the saved transcript's single error string.
  const split =
    entry.status === 'limit' || entry.error === UNEXPECTED_STOP_COPY
      ? entry.error.indexOf('. ')
      : -1;
  const title = split < 0 ? entry.error : entry.error.slice(0, split);
  const kept =
    !entry.changes.length && ['limit', 'failed', 'providerError'].includes(entry.status)
      ? 'Nothing was changed.'
      : undefined;
  const tone =
    entry.status === 'limit' || entry.status === 'refused' || entry.status === 'hostEnded'
      ? 'warning'
      : 'danger';
  return (
    <Notice
      isLive={false}
      tone={tone}
      title={title}
      actions={onRetry && <RetryButtons onRetry={onRetry} undoable={undoable} />}
    >
      {(kept || entry.detail) && (
        <div className="flex flex-col gap-2">
          {kept && <p className="text-muted">{kept}</p>}
          {entry.detail && <Disclosure label="Details">{entry.detail}</Disclosure>}
        </div>
      )}
    </Notice>
  );
}

function SelectedPart({ context }: { context: string }) {
  const { state } = useEditor();
  const part = optionalChartRef(context);
  return (
    <p className="type-caption text-muted">
      Selected: {part ? refLabel(part, state.history.present) : 'Unavailable selection'}
    </p>
  );
}

// Pure transcript updates preserve settled entries, so only the live entry rerenders per delta.
const Entry = memo(function Entry({
  entry,
  afterReversal,
  recovery,
  comparison,
  replaced,
  fresh,
  progress,
  activity,
  onAction,
  status,
  proposedEdit,
  onResolveEdit,
  onContinue,
  undoable,
  onRetry,
  rows,
  onKeepRowsOff,
  onChange,
  markedChange,
  staleChange,
}: {
  entry: TranscriptEntry;
  afterReversal: boolean;
  recovery?: ReactNode;
  comparison?: Comparison;
  replaced: boolean;
  /** Added during this session, so it fades in; entries restored with the chart appear at once. */
  fresh: boolean;
  progress?: string;
  activity?: Activity;
  onAction?: () => void;
  status?: ReplyStatus;
  proposedEdit?: ProposedEdit;
  onResolveEdit?: ConversationProps['onResolveEdit'];
  onContinue?: () => void;
  undoable: boolean;
  rows: ConversationProps['rows'];
  onKeepRowsOff?: ConversationProps['onKeepRowsOff'];
  onRetry?: (options: RetryOptions) => void;
  onChange(replyId: string, index: number, change: ReplyChange): void;
  markedChange?: { replyId: string; changeIndex: number };
  staleChange?: { replyId: string; changeIndex: number };
}) {
  if (entry.role === 'divider')
    return (
      <p
        className={classes('type-caption border-t border-line pt-2 text-muted', fresh && 'fade-in')}
      >
        {entry.text}
      </p>
    );
  if (entry.role === 'you')
    return (
      <article
        aria-label="Your request"
        className={classes('flex flex-col items-end gap-1', fresh && 'fade-in')}
      >
        {entry.context && <SelectedPart context={entry.context} />}
        <p className="type-body max-w-[85%] whitespace-pre-wrap rounded-xs bg-panel px-3 py-2 text-ink">
          {entry.text}
        </p>
      </article>
    );
  return (
    <article
      aria-label="Assistant reply"
      className={classes('flex flex-col gap-2', fresh && 'fade-in')}
    >
      <div
        key={entry.status === 'running' ? 'stream' : 'answer'}
        aria-live={entry.status === 'running' ? 'off' : undefined}
        className="flex flex-col gap-2"
      >
        {!comparison && <ReplyText text={answerText(entry)} />}
        {afterReversal &&
          entry.status === 'done' &&
          !entry.changes.length &&
          !entry.comparison &&
          !comparison && <p className="type-caption text-muted">No chart changes in this reply.</p>}
        {(comparison || entry.comparison) && (
          <ComparisonResult
            replaced={replaced}
            comparison={comparison}
            local={entry.comparison === 'local'}
          />
        )}
        {entry.changes.length > 0 && (
          <ReplyChanges
            changes={entry.changes}
            currentIndex={markedChange?.replyId === entry.id ? markedChange.changeIndex : undefined}
            staleIndex={staleChange?.replyId === entry.id ? staleChange.changeIndex : undefined}
            onChange={(index, change) => onChange(entry.id, index, change)}
          />
        )}
        {proposedEdit ? (
          <ColorReview edit={proposedEdit} resolve={onResolveEdit} />
        ) : entry.status === 'failed' && entry.needs === 'rows' ? (
          <RowsNeeded
            entry={entry}
            rows={rows}
            undoable={undoable}
            onRetry={onRetry}
            onKeepRowsOff={onKeepRowsOff}
          />
        ) : (
          entry.status !== 'running' && (
            <EndingNotice entry={entry} undoable={undoable} onRetry={onRetry} />
          )
        )}
        {status?.text && <p className="type-caption text-muted">{status.text}</p>}
      </div>
      {entry.status === 'running' && !proposedEdit && (
        <ReplyActivity activity={activity} label={activity?.tool ?? progress ?? 'Thinking'} />
      )}
      {(onAction || onContinue) && (
        <div className="flex gap-2">
          {onAction && <Button onPress={onAction}>{undoable ? 'Undo' : 'Redo'}</Button>}
          {onContinue && <Button onPress={onContinue}>Continue</Button>}
        </div>
      )}
      {recovery}
    </article>
  );
});

/** Shows the log and an in-flow control for returning to the latest entry. */
export function Conversation({
  entries,
  recovery,
  comparisons,
  undoReplyId,
  status,
  proposedEdit,
  onResolveEdit,
  onRedo,
  continueReplyId,
  onUndo,
  onContinue,
  onRetry,
  rows,
  onKeepRowsOff,
  onChange,
  markedChange,
  staleChange,
  progress,
  activity,
  bottom,
}: ConversationProps) {
  const previousScrollTop = useRef(0);
  // Entries present on the first render were restored with the chart and don't animate.
  const [restored] = useState(() => new Set(entries.map((entry) => entry.id)));
  const running = entries.some((entry) => entry.role === 'assistant' && entry.status === 'running');
  const lastImport = entries.findLastIndex(
    (entry) => entry.role === 'divider' && entry.text.startsWith('Data changed:'),
  );
  const latest = entries.findLast((entry) => entry.role === 'assistant');
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={bottom.scrollRef}
        onScroll={(event) => {
          const log = event.currentTarget;
          // The hook's last write may share this event with the reader's move, so compare
          // against it as well as the last event's position.
          const movedUp =
            log.scrollTop <
            Math.max(previousScrollTop.current, bottom.state.ignoreScrollToTop ?? 0);
          previousScrollTop.current = log.scrollTop;
          // The hook can ignore scroll events during a resize. A move away from the bottom
          // still expresses reader intent; a layout clamp at the bottom does not.
          if (movedUp && log.scrollHeight - log.clientHeight - log.scrollTop > 1)
            bottom.stopScroll();
        }}
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        aria-busy={running && !proposedEdit}
        className="assistant-log min-h-0 flex-1 overflow-y-auto"
      >
        <div ref={bottom.contentRef} className="flex flex-col gap-4 p-3">
          {entries.map((entry, index) => {
            const previous = entries[index - 2];
            const earlier =
              previous?.role === 'assistant' ? status?.get(previous.id)?.kind : undefined;
            const settledLatest = !running && entry === latest && entry.role === 'assistant';
            const current = status?.get(entry.id);
            const undoable = !running && entry.id === undoReplyId;
            const redoable = !running && onResolveEdit && current?.action === 'redo';
            return (
              <Entry
                key={entry.id}
                entry={entry}
                afterReversal={earlier === 'undone' || earlier === 'superseded'}
                recovery={settledLatest ? recovery : undefined}
                replaced={index < lastImport}
                comparison={comparisons?.get(entry.id)}
                fresh={!restored.has(entry.id)}
                activity={
                  entry.role === 'assistant' && entry.status === 'running' ? activity : undefined
                }
                progress={
                  entry.role === 'assistant' && entry.status === 'running' ? progress : undefined
                }
                onChange={onChange}
                markedChange={markedChange}
                staleChange={staleChange}
                undoable={undoable}
                status={current}
                proposedEdit={entry.id === proposedEdit?.replyId ? proposedEdit : undefined}
                onResolveEdit={onResolveEdit}
                onAction={
                  undoable ? () => onUndo(entry.id) : redoable ? () => onRedo(entry.id) : undefined
                }
                onContinue={settledLatest && entry.id === continueReplyId ? onContinue : undefined}
                rows={rows}
                onKeepRowsOff={onKeepRowsOff}
                onRetry={
                  settledLatest && (entry.retryable || entry.needs === 'rows') && onRetry
                    ? (options) => onRetry(entry.id, options)
                    : undefined
                }
              />
            );
          })}
        </div>
      </div>
      {!bottom.isAtBottom && (
        <div className="border-t border-line px-3 py-1">
          <Button onPress={() => void bottom.scrollToBottom({ animation: 'instant' })}>
            Jump to latest
          </Button>
        </div>
      )}
    </div>
  );
}
