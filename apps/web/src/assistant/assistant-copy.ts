/** The assistant's error and ending copy, mapped from RFC 19's Errors table. */

import { REPLY_LIMITS, type ReplyEnding } from '@openstudio/assistant/loop';
import { ProviderError, type ProviderId } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { assistantTools, toolOperation } from '@openstudio/core/assistant/tools';
import type { EndingDetail } from '@openstudio/core/assistant/transcript';
import { KeyStorageError } from './keys/vault';

/** Sentence shown when candidates fail unexpectedly; candidates never touch the open chart. */
export const UNEXPECTED_REPLY_COPY =
  'The assistant stopped unexpectedly. Your chart is as it was before this reply.';

/** Sentence shown under a reply that hit an unexpected adapter or loop failure; its changes stay. */
export const UNEXPECTED_STOP_COPY = 'The assistant hit an error. Changes so far are kept.';

/** A calculation or chart operation would reveal individual rows. */
export const ROWS_NEEDED = 'This needs individual chart rows. They are off.';
/** A workspace restriction cannot be lifted from the chart. */
export const ROWS_BLOCKED = 'Your workspace does not send rows.';

const STOPPED_COPY = 'Stopped. Changes so far are one undo step.';
const REFUSED_COPY = 'The model declined this request. Rephrase it, or make the change by hand.';
const CONTEXT_LENGTH_COPY =
  'This request is too large for the model. Turn off rows, or choose a larger model.';

/** Names the tool that kept failing in the author's words; the exact refusal goes to the detail. */
function failedCopy(tool: string): string {
  if (tool === 'compute_rows')
    return 'The calculation kept failing. Check the columns and try again.';
  if (tool === 'compare_values')
    return 'The comparison kept failing. Check the columns and try again.';
  if (tool === 'render_chart') return 'The assistant couldn’t draw the chart for review.';
  if (tool === 'revise_opendata') return 'The assistant couldn’t request new data.';
  if (tool === 'suggest_text') return 'It couldn’t finish: its suggestions kept failing.';
  return toolOperation(tool, assistantTools())
    ? 'It couldn’t finish: a chart change kept failing.'
    : 'The assistant couldn’t complete this request.';
}

/** Provider failures that may pass on a second try, unlike a refused key or an empty balance. */
const RETRYABLE_PROVIDER_ERRORS = new Set<ProviderError['kind']>([
  'rateLimit',
  'overloaded',
  'network',
  'badRequest',
]);

function quoteSentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? `“${trimmed}”` : `“${trimmed}”.`;
}

function hostFromUrl(baseUrl?: string): string | undefined {
  const trimmed = baseUrl?.trim();
  if (!trimmed) return undefined;
  try {
    return new URL(trimmed).host || trimmed;
  } catch {
    return trimmed;
  }
}

function providerErrorCopy(error: ProviderError, label: string, rows = false): string {
  switch (error.kind) {
    case 'organization':
      return error.message;
    case 'auth':
      return `${label} no longer accepts this key. Sign in again or paste a new key.`;
    case 'credit':
      return `${label} declined the request: out of credit. Add credit or choose another model.`;
    case 'rateLimit':
      return `${label} declined the request: rate limited. Try again in a minute, or choose another model.`;
    case 'overloaded':
    case 'network':
      return `${label} is not answering right now. Try again in a minute, or choose another model.`;
    case 'contextLength':
      return rows
        ? CONTEXT_LENGTH_COPY
        : 'This request is too large for the model. Start a new conversation or choose a larger model.';
    case 'badRequest':
      return `${label} declined the request. Try again, or choose another model.`;
  }
}

const LIMIT_NEXT_STEP = 'Changes so far are one undo step.';

/** Names the per-reply limit; the conversation offers Continue. */
function limitCopy(which: 'toolCalls' | 'turns' | 'maxTokens'): string {
  if (which === 'toolCalls') {
    return `Stopped at the ${REPLY_LIMITS.toolCalls}-tool-call limit. ${LIMIT_NEXT_STEP}`;
  }
  if (which === 'turns') {
    return `Stopped at the ${REPLY_LIMITS.turns}-round limit. ${LIMIT_NEXT_STEP}`;
  }
  return `Stopped at the answer length limit. ${LIMIT_NEXT_STEP}`;
}

/**
 * Returns the sentence shown for a reply ending, or undefined when the reply finished normally.
 * @throws Never.
 */
export function endingCopy(
  ending: ReplyEnding,
  provider: ProviderId,
  rows = false,
): string | undefined {
  const label = PROVIDERS[provider].label;
  switch (ending.kind) {
    case 'done':
      return undefined;
    case 'stopped':
      return STOPPED_COPY;
    case 'refused':
      return REFUSED_COPY;
    case 'failed':
      return ending.code === 'rowsWithheld' ? ROWS_NEEDED : failedCopy(ending.operation);
    case 'limit':
      return limitCopy(ending.which);
    case 'providerError':
      return providerErrorCopy(ending.error, label, rows);
    case 'hostEnded':
      return ending.message;
  }
}

/**
 * Returns what a reply ending carries besides its sentence: the exact refusal, and
 * whether sending the same request again may succeed.
 * @throws Never.
 */
export function endingDetail(ending: ReplyEnding): EndingDetail {
  if (ending.kind === 'failed' && ending.code === 'rowsWithheld')
    return { needs: 'rows', detail: ending.message };
  if (ending.kind === 'failed')
    return { ...(ending.message.trim() ? { detail: ending.message.trim() } : {}), retryable: true };
  if (ending.kind === 'providerError')
    return {
      ...(ending.error.message.trim() ? { detail: ending.error.message.trim() } : {}),
      retryable: RETRYABLE_PROVIDER_ERRORS.has(ending.error.kind),
    };
  return {};
}

/**
 * Returns the setup card's message for a failed provider connection.
 * @throws Never.
 */
export function connectCopy(error: unknown, provider: ProviderId, baseUrl?: string): string {
  const label = PROVIDERS[provider].label;
  if (error instanceof KeyStorageError) return error.message;
  if (error instanceof ProviderError) {
    if (error.kind === 'auth') {
      const detail = error.message.trim();
      return detail
        ? `${label} refused this key: ${quoteSentence(detail)} Check that you copied all of it.`
        : `${label} refused this key. Check that you copied all of it.`;
    }
    if (error.kind === 'network') {
      if (provider === 'custom' || baseUrl?.trim()) {
        const host = hostFromUrl(baseUrl) ?? label;
        return `${host} did not answer this page. It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.`;
      }
      return `${label} is not answering right now. Try again in a minute, or choose another model.`;
    }
    if (error.kind === 'badRequest') {
      const detail = error.message.trim();
      return detail
        ? `${label} refused this connection: ${quoteSentence(detail)} Check the base URL and model name.`
        : `${label} declined this connection request.`;
    }
    return providerErrorCopy(error, label);
  }
  return `Could not connect to ${label}. Try again.`;
}

/** Public-data setup and plan labels, shared by the panel and its acceptance tests. */
export {
  OPENDATA_GET_KEY_COPY,
  OPENDATA_KEY_COPY,
  OPENDATA_PASTE_COPY,
  REMEMBER_DEVICE_COPY,
} from './keys/opendata-copy';
export const FIND_DATA_MODEL_COPY = 'Model';
export const USE_DATA_COPY = 'Use this data';
export const DATA_SHAPING_COPY = 'How it was shaped';
export const DATA_LIMITATION_COPY = 'Known limitation';

/**
 * Who can read the query a plan saves, shown before the author accepts it. The query and its
 * parameters go into the project document, so they travel with every copy and backup and return
 * to the assistant on a later data change, but never into the published chart or its data download.
 */
export const PLAN_PROVENANCE_COPY =
  '“Use this data” saves the query and parameters in the project. Anyone with a copy or backup can read them. The assistant reuses them if you ask to change the data. Reader files leave them out.';

/** The table request guidance shown before the author sends anything. */
export const DESCRIBE_DATA_COPY =
  'The assistant queries this dataset into one table for your chart. Say what to measure, for which places or groups, and over what period. You choose the chart after.';
export const FIND_DATA_EXAMPLES_COPY = 'Try one of these';
export const FIND_DATA_REQUEST_COPY = 'Data request';

/** A new public preview is separate from sharing the chart's current rows. */
export const REVISION_PRIVACY_COPY =
  'A data change can send saved SQL and parameters to the model. OpenData may receive searches and SQL. The model may see up to 50 public preview rows.';

/** Separates the initial data question from optional public searches and previews. */
export function findDataPrivacyCopy(
  provider: string,
  {
    workspace,
    revision,
    followUp,
  }: { workspace?: boolean; revision?: boolean; followUp?: boolean } = {},
): string {
  const destination = workspace
    ? `to ${provider} through this workspace’s server`
    : `directly to ${provider}`;
  const first = followUp
    ? 'Send passes your follow-up and any retained review history'
    : revision
      ? 'Reviewing a data change sends your question, saved SQL and parameters'
      : 'Find data sends your question, dataset facts, column names and types';
  return `${first} ${destination}. OpenData may receive searches and SQL. The model may then see metadata, up to 5 samples per column and up to 50 public preview rows.`;
}

/** Find-data endings describe the search and never imply chart edits or row sharing. */
export function findDataEndingCopy(ending: ReplyEnding, provider: ProviderId): string | undefined {
  switch (ending.kind) {
    case 'done':
      return undefined;
    case 'stopped':
      return 'Stopped searching for data.';
    case 'refused':
      return 'The model declined this data request. Try rephrasing your question.';
    case 'failed':
      return 'The data search kept failing. Try a different question or dataset.';
    case 'limit':
      if (ending.which === 'toolCalls')
        return `Stopped after ${REPLY_LIMITS.toolCalls} searches and data checks, the most one request can make. Try a narrower question.`;
      if (ending.which === 'turns')
        return `Stopped after ${REPLY_LIMITS.turns} rounds with the model, the most one data request can take. Try a narrower question.`;
      return 'The model reached its answer length limit. Try a narrower question.';
    case 'providerError':
      return ending.error.kind === 'contextLength'
        ? 'This data request is too large for the model. Try a narrower question or a larger model.'
        : providerErrorCopy(ending.error, PROVIDERS[provider].label);
    case 'hostEnded':
      return ending.message;
  }
}

/** The empty conversation's next-step block on a chart with data. */
export const NEXT_STEP_HEADING = 'Next step';
export const NEXT_STEP_SENTENCE =
  'The assistant can suggest charts with a title and description, or you can choose a chart type in Visualize.';
export const NEXT_STEP_CHOOSE_SENTENCE = 'Choose a chart type in Visualize.';
export const NEXT_STEP_EXAMPLES_LABEL = 'Or ask for something specific';
