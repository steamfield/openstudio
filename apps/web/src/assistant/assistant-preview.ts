/** Pure request-context and wire-body builders shared by `send()` and `preview()`. */

import { anthropicRequestBody } from '@openstudio/assistant/adapters/anthropic-request';
import { geminiRequestBody } from '@openstudio/assistant/adapters/gemini-request';
import { openAIChatRequestBody } from '@openstudio/assistant/adapters/openai-chat-request';
import { buildTurnRequest, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import type { NativeMessage, ProviderId } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import {
  type AssistantContext,
  buildAssistantContext,
  type ColumnSummary,
  ROW_LIMITS,
  renderContext,
} from '@openstudio/core/assistant/context';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { type ChartRef, parseRef } from '@openstudio/core/chart-ref';
import type { StudioProject } from '@openstudio/core/project';
import type { Connection, SendContext, SentPreview } from './assistant-session';

/** Inputs needed to build the "See what is sent" preview without any API key. */
export interface PreviewRequest {
  project: StudioProject;
  sendRows: boolean;
  connection: Connection;
  nativeMessages: readonly NativeMessage[];
  request: string;
  context?: SendContext;
  /** The connected client's own user-message builder, so the preview wraps text as the wire does. */
  userMessage?(text: string): NativeMessage;
}

function parseOptionalRef(selected?: string): ChartRef | undefined {
  if (selected === undefined) return undefined;
  try {
    return parseRef(selected);
  } catch {
    return undefined;
  }
}

/**
 * Builds the structured chart context and rendered user message sent to `runReply`.
 * @throws Never for a valid project.
 */
export function buildTurnMessage(
  project: StudioProject,
  sendRows: boolean,
  request: string,
  context?: SendContext,
): { built: AssistantContext; text: string } {
  const selected = parseOptionalRef(context?.selected);
  const built = buildAssistantContext(project, {
    sendRows,
    ...(selected === undefined ? {} : { selected }),
    ...(context?.checks === undefined ? {} : { checks: context.checks }),
  });
  const rendered = renderContext(built);
  const trimmed = request.trim();
  const text = trimmed ? `${rendered}\n\nAuthor request:\n${trimmed}` : rendered;
  return { built, text };
}

// Used only before a connection exists, when no client can wrap the text itself.
function unconnectedUserMessage(provider: ProviderId, text: string): NativeMessage {
  const adapter = PROVIDERS[provider].adapter;
  if (adapter === 'gemini') return { provider, message: { role: 'user', parts: [{ text }] } };
  return { provider, message: { role: 'user', content: text } };
}

function summarizeColumn(column: ColumnSummary): string {
  if (column.hidden) return `${column.name}, ${column.type}, hidden`;
  if (column.min !== undefined && column.max !== undefined) {
    return `${column.name}, ${column.type}, ${column.min} to ${column.max}`;
  }
  if (column.earliest !== undefined && column.latest !== undefined) {
    return `${column.name}, ${column.type}, ${column.earliest} to ${column.latest}`;
  }
  if (column.valueCount !== undefined) {
    return `${column.name}, ${column.type}, ${column.valueCount} values`;
  }
  return `${column.name}, ${column.type}`;
}

function summarizeRows(project: StudioProject, built: AssistantContext, sendRows: boolean): string {
  const total = project.spec.data.length;
  if (!sendRows) {
    if (total === 0) return 'Not sent.';
    const next =
      total > ROW_LIMITS.full ? `the first ${ROW_LIMITS.sample} of ${total}` : `all ${total}`;
    return `Not sent. Turn on Send rows for this chart to send ${next}.`;
  }
  if (!built.rows) return 'No rows in this chart.';
  return built.rows.sample
    ? `First ${built.rows.rows.length} of ${built.rows.total} rows.`
    : `All ${built.rows.total} rows.`;
}

/**
 * Formats the next outbound provider request as human-readable parts and wire JSON without any key.
 * @throws Never for a valid project.
 */
export function buildSentPreview(input: PreviewRequest): SentPreview {
  const { built, text } = buildTurnMessage(
    input.project,
    input.sendRows,
    input.request,
    input.context,
  );
  const provider: ProviderId =
    input.connection.state === 'connected' ? input.connection.key.provider : 'openrouter';
  const model = input.connection.state === 'connected' ? input.connection.model : '';
  const userMessage = input.userMessage?.(text) ?? unconnectedUserMessage(provider, text);
  const messages = [...input.nativeMessages, userMessage];
  const turn = buildTurnRequest(
    { model, system: SYSTEM_PROMPT, tools: assistantTools() },
    messages,
  );
  const adapter = PROVIDERS[provider].adapter;
  const body =
    adapter === 'anthropic-messages'
      ? anthropicRequestBody(turn)
      : adapter === 'gemini'
        ? geminiRequestBody(turn)
        : openAIChatRequestBody(turn, provider);
  const parts = [
    {
      label: 'Your words',
      text: input.nativeMessages.length
        ? 'This conversation so far, and the request you are writing'
        : 'The request you are writing',
    },
    { label: 'The chart', text: 'Its settings: type, title, colors, axes, labels and notes' },
    {
      label: 'Columns',
      text: built.columns.length ? built.columns.map(summarizeColumn).join('; ') : 'None',
    },
    { label: 'Rows', text: summarizeRows(input.project, built, input.sendRows) },
    { label: 'Tools', text: 'Every edit it can make, described so the model can call it' },
  ];
  return { parts, body: JSON.stringify(body, null, 2) };
}
