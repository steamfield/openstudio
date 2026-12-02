/** Renders transcript entries in reading order and follows replies until the reader scrolls away. */

import type { ReplyChange, TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { memo, useRef } from 'react';
import type { useStickToBottom } from 'use-stick-to-bottom';
import { Button, Disclosure, Notice } from '../ui';
import { ReplyChanges } from './ReplyChanges';

/** Inputs to the transcript log, with undo availability decided by the session. */
export interface ConversationProps {
  entries: TranscriptEntry[];
  undoReplyId?: string;
  onUndo(id: string): void;
  /** Sends a reply's request again, after undoing its changes when `undo` is true. Absent when read-only. */
  onRetry?(id: string, undo: boolean): void;
  onChange(replyId: string, index: number, change: ReplyChange): void;
  markedChange?: { replyId: string; changeIndex: number };
  bottom: ReturnType<typeof useStickToBottom>;
}

type AssistantEntry = Extract<TranscriptEntry, { role: 'assistant' }>;

/** What happened to the reply's changes, for endings whose sentence doesn't already say. */
function keptLine(entry: AssistantEntry, undoable: boolean): string | undefined {
  if (entry.status !== 'failed' && entry.status !== 'providerError') return undefined;
  if (!entry.changes.length) return 'Nothing was changed.';
  return undoable
    ? 'The changes above are kept as one step you can undo.'
    : 'The changes above are kept.';
}

/** The ending's sentence, what was kept, the exact message and, when it may help, a retry. */
function EndingNotice({
  entry,
  undoable,
  onRetry,
}: {
  entry: AssistantEntry;
  undoable: boolean;
  onRetry?: (undo: boolean) => void;
}) {
  if (!entry.error) return null;
  const kept = keptLine(entry, undoable);
  return (
    <Notice
      tone="danger"
      title={entry.error}
      isLive={false}
      actions={
        onRetry && (
          <>
            <Button onPress={() => onRetry(false)}>Try again</Button>
            {undoable && <Button onPress={() => onRetry(true)}>Undo and try again</Button>}
          </>
        )
      }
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

// Pure transcript updates preserve settled entries, so only the live entry rerenders per delta.
const Entry = memo(function Entry({
  entry,
  onUndo,
  undoable,
  onRetry,
  onChange,
  markedChange,
}: {
  entry: TranscriptEntry;
  onUndo?: () => void;
  undoable: boolean;
  onRetry?: (undo: boolean) => void;
  onChange(replyId: string, index: number, change: ReplyChange): void;
  markedChange?: { replyId: string; changeIndex: number };
}) {
  if (entry.role === 'divider')
    return <p className="type-caption border-t border-line pt-2 text-muted">{entry.text}</p>;
  return (
    <article
      aria-label={entry.role === 'you' ? 'Your request' : 'Assistant reply'}
      className="flex flex-col gap-2"
    >
      <span className="type-caption text-muted">{entry.role === 'you' ? 'You' : 'Assistant'}</span>
      {entry.role === 'you' && entry.context && (
        <p className="type-caption text-muted">Selected: {entry.context}</p>
      )}
      {entry.text && <p className="type-body whitespace-pre-wrap text-ink">{entry.text}</p>}
      {entry.role === 'assistant' && (
        <>
          {entry.changes.length > 0 && (
            <ReplyChanges
              changes={entry.changes}
              currentIndex={
                markedChange?.replyId === entry.id ? markedChange.changeIndex : undefined
              }
              onChange={(index, change) => onChange(entry.id, index, change)}
            />
          )}
          {entry.status !== 'running' && (
            <EndingNotice entry={entry} undoable={undoable} onRetry={onRetry} />
          )}
          {entry.status === 'running' && (
            <output aria-label="Working" className="type-caption text-muted">
              Working
            </output>
          )}
          {onUndo && (
            <div>
              <Button onPress={onUndo}>Undo</Button>
            </div>
          )}
        </>
      )}
    </article>
  );
});

/** Shows the log and an in-flow control for returning to the latest entry. */
export function Conversation({
  entries,
  undoReplyId,
  onUndo,
  onRetry,
  onChange,
  markedChange,
  bottom,
}: ConversationProps) {
  const previousScrollTop = useRef(0);
  const running = entries.some((entry) => entry.role === 'assistant' && entry.status === 'running');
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
        aria-busy={running}
        className="assistant-log min-h-0 flex-1 overflow-y-auto"
      >
        <div ref={bottom.contentRef} className="flex flex-col gap-4 p-3">
          {entries.map((entry) => {
            const settledLatest = !running && entry === latest && entry.role === 'assistant';
            const undoable = settledLatest && entry.changes.length > 0 && entry.id === undoReplyId;
            return (
              <Entry
                key={entry.id}
                entry={entry}
                onChange={onChange}
                markedChange={markedChange}
                undoable={undoable}
                onUndo={undoable ? () => onUndo(entry.id) : undefined}
                onRetry={
                  settledLatest && entry.retryable && onRetry
                    ? (undo) => onRetry(entry.id, undo)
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
