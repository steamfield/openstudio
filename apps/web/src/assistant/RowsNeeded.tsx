/** Shows what one retry shares, after any changes already made by the reply. */
import type { TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { Button, Disclosure, Notice } from '../ui';
import { ROWS_BLOCKED, ROWS_NEEDED } from './assistant-copy';
import type { RetryOptions } from './assistant-session';
import type { ConversationProps } from './Conversation';

/** Offers sharing only when the current destination and workspace permit it. */
export function RowsNeeded({
  entry,
  rows,
  undoable,
  onRetry,
  onKeepRowsOff,
}: {
  entry: Extract<TranscriptEntry, { role: 'assistant' }>;
  rows: ConversationProps['rows'];
  undoable: boolean;
  onRetry?: (options: RetryOptions) => void;
  onKeepRowsOff?: ConversationProps['onKeepRowsOff'];
}) {
  const share = !rows.blocked && rows.provider && onRetry;
  return (
    <Notice
      isLive={false}
      tone="warning"
      title={rows.blocked ? ROWS_BLOCKED : ROWS_NEEDED}
      actions={
        share && (
          <>
            <Button onPress={() => share({ shareRows: true })}>Share once and retry</Button>
            {onKeepRowsOff && (
              <Button onPress={() => onKeepRowsOff(entry.id)}>Keep rows off</Button>
            )}
            {undoable && <Button onPress={() => share({ undo: true })}>Undo and try again</Button>}
          </>
        )
      }
    >
      <div className="flex flex-col gap-2">
        {entry.changes.length > 0 && (
          <p>The changes above were applied. The rest of the request is unfinished.</p>
        )}
        {share && (
          <p>
            {rows.provider} will receive all rows up to 5,000, otherwise the first 200, for this
            reply and its tool calls. Later requests may include values in the answer or chart text.
          </p>
        )}
        {entry.detail && <Disclosure label="Details">{entry.detail}</Disclosure>}
      </div>
    </Notice>
  );
}
