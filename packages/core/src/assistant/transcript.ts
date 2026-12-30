/**
 * Provider-neutral assistant transcript types and pure state updaters used by
 * the panel and stored in the chart library record.
 */

import type { OperationName } from '../operations/types';

/** One chart change recorded under an assistant reply. */
export interface ReplyChange {
  /** Human-readable operation label shown under the reply. */
  label: string;
  /** Operation that produced the change. */
  operation: OperationName;
  /** Formatted `ChartRef` string the call targeted, if any. */
  ref?: string;
  /** What else the operation changed or kept when applied. */
  notice?: string;
}

/** How an assistant reply ended, shared with the reply loop. */
export type ReplyEndingKind =
  'done' | 'stopped' | 'refused' | 'failed' | 'limit' | 'providerError' | 'hostEnded';

/** One entry in the provider-neutral conversation transcript. */
export type TranscriptEntry =
  | { role: 'you'; id: string; text: string; context?: string }
  | {
      role: 'assistant';
      id: string;
      text: string;
      changes: ReplyChange[];
      status: 'running' | ReplyEndingKind;
      /** The author-facing sentence for an ending that was not `done`. */
      error?: string;
      /** The exact refusal behind `error`, shown on request. */
      detail?: string;
      /** Whether sending the same request again may succeed. */
      retryable?: boolean;
      /** What the request needs from the author before it can be finished. */
      needs?: 'rows';
      /** Marks an answer calculated in the browser and never sent. Its values are not saved. */
      comparison?: 'local';
      /** Last known reversal of this reply's edits. History actions stay in the editor. */
      reversal?: 'undone' | 'redone' | 'partial';
    }
  | { role: 'divider'; id: string; text: string };

/** Ordered provider-neutral transcript for one chart. */
export interface Transcript {
  entries: TranscriptEntry[];
}

/**
 * Returns an empty transcript.
 * @throws {Error} Never.
 */
export function emptyTranscript(): Transcript {
  return { entries: [] };
}

/**
 * Returns a new transcript with a user request entry appended.
 * @throws {Error} Never.
 */
export function addRequest(
  transcript: Transcript,
  id: string,
  text: string,
  context?: string,
): Transcript {
  return {
    entries: [
      ...transcript.entries,
      { role: 'you', id, text, ...(context === undefined ? {} : { context }) },
    ],
  };
}

/**
 * Returns a new transcript with a running assistant reply entry appended.
 * @throws {Error} Never.
 */
export function startReply(transcript: Transcript, id: string): Transcript {
  return {
    entries: [
      ...transcript.entries,
      { role: 'assistant', id, text: '', changes: [], status: 'running' },
    ],
  };
}

/**
 * Returns a new transcript with `delta` appended to the assistant reply matching `id`.
 * An unknown ID leaves the entries unchanged.
 * @throws {Error} Never.
 */
export function appendReplyText(
  transcript: Transcript,
  id: string,
  delta: string,
  newParagraph = false,
): Transcript {
  if (!delta) return transcript;
  return updateReply(transcript, id, (reply) => ({
    ...reply,
    text: reply.text + (newParagraph && reply.text.trim() ? '\n\n' : '') + delta,
  }));
}

/**
 * Returns a new transcript with `change` appended to the assistant reply matching `id`.
 * @throws {Error} Never.
 */
export function addReplyChange(
  transcript: Transcript,
  id: string,
  change: ReplyChange,
): Transcript {
  return updateReply(transcript, id, (reply) => ({
    ...reply,
    changes: [...reply.changes, { ...change }],
  }));
}

/** What an ending that was not `done` carries besides its sentence. */
export interface EndingDetail {
  detail?: string;
  retryable?: boolean;
  needs?: 'rows';
}

/**
 * Returns a new transcript with the assistant reply matching `id` marked finished.
 * Omitting `error` clears any earlier error, detail, retry flag and need on that reply.
 * @throws {Error} Never.
 */
export function endReply(
  transcript: Transcript,
  id: string,
  status: ReplyEndingKind,
  error?: string,
  { detail, retryable, needs }: EndingDetail = {},
): Transcript {
  return updateReply(
    transcript,
    id,
    ({ error: _error, detail: _detail, retryable: _retryable, needs: _needs, ...reply }) => ({
      ...reply,
      status,
      ...(error === undefined ? {} : { error }),
      ...(error === undefined || detail === undefined ? {} : { detail }),
      ...(error === undefined || !retryable ? {} : { retryable: true }),
      ...(error === undefined || needs === undefined ? {} : { needs }),
    }),
  );
}

/**
 * Returns a new transcript with a conversation divider entry appended.
 * @throws {Error} Never.
 */
export function addDivider(transcript: Transcript, id: string, text: string): Transcript {
  return { entries: [...transcript.entries, { role: 'divider', id, text }] };
}

type AssistantReply = Extract<TranscriptEntry, { role: 'assistant' }>;

function updateReply(
  transcript: Transcript,
  id: string,
  update: (reply: AssistantReply) => AssistantReply,
): Transcript {
  return {
    entries: transcript.entries.map((entry) =>
      entry.role === 'assistant' && entry.id === id ? update(entry) : entry,
    ),
  };
}

/** Stops replies interrupted by closing or reopening their chart. */
export function settleTranscript(transcript: Transcript): Transcript {
  if (!transcript.entries.some((entry) => entry.role === 'assistant' && entry.status === 'running'))
    return transcript;
  return {
    entries: transcript.entries.map((entry) =>
      entry.role === 'assistant' && entry.status === 'running'
        ? { ...entry, status: 'stopped' }
        : entry,
    ),
  };
}
