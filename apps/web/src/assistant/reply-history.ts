/** Keeps OpenData handoffs current in both provider history and its text-only fallback. */
import type { ModelClient, NativeMessage } from '@openstudio/assistant/model-client';
import type { Transcript } from '@openstudio/core/assistant/transcript';
import type { AssistantContinuation, AssistantRecord } from '@openstudio/library/assistant-record';
import type { SendContext } from './assistant-session';
import type { ReplyStatus } from './reply-status';

/** A reopened chart keeps the selected part and the accepted brief, but no native history. */
export function previousRequest(
  { entries }: Transcript,
  sent: ReadonlyMap<string, SendContext | undefined>,
  id: string,
  receipt?: AssistantContinuation,
  mode?: AssistantRecord['requestMode'],
) {
  const index = entries.findIndex((entry) => entry.id === id);
  const request = entries[index - 1];
  const entry = entries[index];
  if (request?.role !== 'you' || entry?.role !== 'assistant') return;
  let context = sent.get(id);
  if (!sent.has(id)) {
    if (request.context !== undefined) context = { selected: request.context };
    const kind = mode?.replyId === id ? mode.kind : undefined;
    if (kind === 'sizeReview') context = { ...context, reviewSizes: true };
    if (kind === 'continuation' && !receipt) return;
    const legacy = !mode && request.text === receipt?.brief.join('\n\n').trim();
    if (receipt && (kind === 'continuation' || legacy)) {
      const { rows, columns } = receipt;
      context = { ...context, continuation: { rows, columns } };
    }
  }
  return { request, entry, context };
}

/** One conversation with one provider. */
export class ReplyHistory {
  native: NativeMessage[] = [];
  private text: NativeMessage[] = [];
  private reviews = new Map<string, NativeMessage>();

  private requests: string[] = [];

  /** Identify earlier turns by position without repeating labels or old row values. */
  withStatus(request: string, statuses: ReadonlyMap<string, ReplyStatus>, earlyId?: string) {
    if (!request.trim()) return request;
    const lines: string[] = [];
    for (const [index, id] of this.requests.entries()) {
      const status = statuses.get(id);
      if (!status || status.kind === 'unverifiable') continue;
      if (id === earlyId && status.kind !== 'superseded') continue;
      lines.push(`${index + 1}. ${status.text}`);
    }
    return lines.length
      ? `${request.trim()}\n\nCurrent edit status by earlier request:\n${lines.join('\n')}`
      : request;
  }

  remember(
    id: string,
    client: ModelClient,
    author: string,
    answer: string,
    reviewId?: string,
    editNote?: NativeMessage,
  ) {
    this.requests.push(id);
    this.text.push(client.userMessage(author));
    // The loop ends a handoff with a plain assistant note. Both histories can share it.
    const note = reviewId && this.native.at(-1);
    if (reviewId && note) {
      this.reviews.set(reviewId, note);
      this.text.push(note);
    } else if (editNote) this.text.push(editNote);
    else if (answer) this.text.push(client.assistantMessage(answer));
  }

  replace(previous: NativeMessage, next: NativeMessage) {
    const replace = (message: NativeMessage) => (message === previous ? next : message);
    this.native = this.native.map(replace);
    this.text = this.text.map(replace);
  }

  restoreText() {
    this.native = [...this.text];
  }

  reviewMessage(
    transcript: Transcript,
    id: string,
    text: string,
    client: ModelClient | null,
  ): Transcript {
    const entries = transcript.entries.map((entry) => {
      if (entry.id !== id || entry.role !== 'assistant') return entry;
      const deferred = ' I haven’t applied the other chart edits.';
      const final = entry.text.endsWith(deferred) ? text + deferred : text;
      const previous = this.reviews.get(id);
      if (previous && client) {
        const next = client.assistantMessage(final);
        this.replace(previous, next);
        this.reviews.set(id, next);
      }
      const start = entry.text.lastIndexOf('\n\n');
      return { ...entry, text: start < 0 ? final : entry.text.slice(0, start + 2) + final };
    });
    return { entries };
  }
}
