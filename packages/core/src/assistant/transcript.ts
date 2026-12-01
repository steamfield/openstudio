import type { OperationName } from '../operations/types';

/**
 * Provider-neutral assistant transcript types and pure state updaters used by
 * the panel and stored in the chart library record.
 */

/** One chart change recorded under an assistant reply. */
export interface ReplyChange {
  /** Human-readable operation label shown under the reply. */
  label: string;
  /** Operation that produced the change. */
  operation: OperationName;
  /** Formatted `ChartRef` string the call targeted, if any. */
  ref?: string;
}

/** One entry in the provider-neutral conversation transcript. */
export type TranscriptEntry =
  | { role: 'you'; id: string; text: string; context?: string }
  | {
      role: 'assistant';
      id: string;
      text: string;
      changes: ReplyChange[];
      status: 'running' | 'done' | 'stopped' | 'failed';
      error?: string;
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
  throw new Error('not implemented');
}

/**
 * Returns a new transcript with a user request entry appended.
 * @throws {Error} Never.
 */
export function addRequest(
  _transcript: Transcript,
  _id: string,
  _text: string,
  _context?: string,
): Transcript {
  throw new Error('not implemented');
}

/**
 * Returns a new transcript with a running assistant reply entry appended.
 * @throws {Error} Never.
 */
export function startReply(_transcript: Transcript, _id: string): Transcript {
  throw new Error('not implemented');
}

/**
 * Returns a new transcript with `delta` appended to the assistant reply matching `id`.
 * @throws {Error} Never.
 */
export function appendReplyText(_transcript: Transcript, _id: string, _delta: string): Transcript {
  throw new Error('not implemented');
}

/**
 * Returns a new transcript with `change` appended to the assistant reply matching `id`.
 * @throws {Error} Never.
 */
export function addReplyChange(
  _transcript: Transcript,
  _id: string,
  _change: ReplyChange,
): Transcript {
  throw new Error('not implemented');
}

/**
 * Returns a new transcript with the assistant reply matching `id` marked finished.
 * @throws {Error} Never.
 */
export function endReply(
  _transcript: Transcript,
  _id: string,
  _status: 'done' | 'stopped' | 'failed',
  _error?: string,
): Transcript {
  throw new Error('not implemented');
}

/**
 * Returns a new transcript with a conversation divider entry appended.
 * @throws {Error} Never.
 */
export function addDivider(_transcript: Transcript, _id: string, _text: string): Transcript {
  throw new Error('not implemented');
}
