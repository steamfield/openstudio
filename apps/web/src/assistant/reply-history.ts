/** Keeps OpenData handoffs current in both provider history and its text-only fallback. */
import type { ModelClient, NativeMessage } from '@openstudio/assistant/model-client';
import type { Transcript } from '@openstudio/core/assistant/transcript';
import type { AssistantContinuation } from '@openstudio/library/assistant-record';
import type { SendContext } from './assistant-session';

/** A reopened chart keeps the selected part and the accepted brief, but no native history. */
export function previousRequest(
  { entries }: Transcript,
  sent: ReadonlyMap<string, SendContext | undefined>,
  id: string,
  receipt?: AssistantContinuation,
) {
  const index = entries.findIndex((entry) => entry.id === id);
  const request = entries[index - 1];
  const entry = entries[index];
  if (request?.role !== 'you' || entry?.role !== 'assistant') return;
  let context = sent.get(id);
  if (!sent.has(id)) {
    if (request.context !== undefined) context = { selected: request.context };
    if (receipt && request.text === receipt.brief.join('\n\n').trim()) {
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

  remember(client: ModelClient, author: string, answer: string, reviewId?: string) {
    this.text.push(client.userMessage(author));
    // The loop ends a handoff with a plain assistant note. Both histories can share it.
    const note = reviewId && this.native.at(-1);
    if (reviewId && note) {
      this.reviews.set(reviewId, note);
      this.text.push(note);
    } else if (answer) this.text.push(client.assistantMessage(answer));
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
        const replace = (message: NativeMessage) => (message === previous ? next : message);
        this.native = this.native.map(replace);
        this.text = this.text.map(replace);
        this.reviews.set(id, next);
      }
      return { ...entry, text: final };
    });
    return { entries };
  }
}
