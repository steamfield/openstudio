/** Renders transcript entries in reading order and follows replies until the reader scrolls away. */

import type { ReplyChange, TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { memo, useRef } from 'react';
import type { useStickToBottom } from 'use-stick-to-bottom';
import { Button, Notice } from '../ui';
import { ReplyChanges } from './ReplyChanges';

/** Inputs to the transcript log, with undo availability decided by the session. */
export interface ConversationProps {
  entries: TranscriptEntry[];
  undoReplyId?: string;
  onUndo(id: string): void;
  onChange(replyId: string, index: number, change: ReplyChange): void;
  markedChange?: { replyId: string; changeIndex: number };
  bottom: ReturnType<typeof useStickToBottom>;
}

// Pure transcript updates preserve settled entries, so only the live entry rerenders per delta.
const Entry = memo(function Entry({
  entry,
  onUndo,
  onChange,
  markedChange,
}: {
  entry: TranscriptEntry;
  onUndo?: () => void;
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
      {entry.role === 'assistant' && entry.status !== 'running' && entry.error ? (
        <Notice tone="danger" title={entry.error} isLive={false} />
      ) : (
        <p className="type-body whitespace-pre-wrap text-ink">{entry.text}</p>
      )}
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
          {entries.map((entry) => (
            <Entry
              key={entry.id}
              entry={entry}
              onChange={onChange}
              markedChange={markedChange}
              onUndo={
                !running &&
                entry === latest &&
                entry.role === 'assistant' &&
                entry.changes.length > 0 &&
                entry.id === undoReplyId
                  ? () => onUndo(entry.id)
                  : undefined
              }
            />
          ))}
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
