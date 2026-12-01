/** The assistant's error and ending copy, from RFC 19's Errors table. */

import type { ReplyEnding } from '@openstudio/assistant/loop';
import type { ProviderId } from '@openstudio/assistant/model-client';

/** The sentence shown in place of a reply for its ending; undefined for a reply that finished. Lane 4/a implements it. */
export function endingCopy(_ending: ReplyEnding, _provider: ProviderId): string | undefined {
  throw new Error('endingCopy is not implemented yet.');
}

/** The setup card's message for a failed connect. Lane 4/a implements it. */
export function connectCopy(_error: unknown, _provider: ProviderId, _baseUrl?: string): string {
  throw new Error('connectCopy is not implemented yet.');
}
