/** Pure request-context and wire-body builders shared by `send()` and `preview()`. */

import { REPLY_LIMITS, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import type { NativeMessage, ProviderId, ToolDefinition } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { lowerTools } from '@openstudio/assistant/schema-lowering';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import {
  type AssistantContext,
  buildAssistantContext,
  type ColumnSummary,
  ROW_LIMITS,
  renderContext,
} from '@openstudio/core/assistant/context';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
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

function allToolDefinitions(): ToolDefinition[] {
  return [
    ...assistantTools().map(({ name, description, input }) => ({ name, description, input })),
    COMPUTE_TOOL,
    SUGGEST_TOOL,
  ];
}

function userMessageForPreview(provider: ProviderId, text: string): NativeMessage {
  const adapter = PROVIDERS[provider].adapter;
  if (adapter === 'gemini') return { provider, message: { role: 'user', parts: [{ text }] } };
  return { provider, message: { role: 'user', content: text } };
}

function anthropicBody(
  model: string,
  messages: readonly NativeMessage[],
  tools: readonly ToolDefinition[],
): Record<string, unknown> {
  return {
    model,
    max_tokens: REPLY_LIMITS.maxTokens,
    system: SYSTEM_PROMPT,
    stream: true,
    messages: messages.map(({ message }) => message),
    tools: lowerTools(tools, 'anthropic').tools.map(({ name, description, input }) => ({
      name,
      description,
      input_schema: input,
    })),
  };
}

function geminiBody(
  messages: readonly NativeMessage[],
  tools: readonly ToolDefinition[],
): Record<string, unknown> {
  const lowered = lowerTools(tools, 'gemini').tools;
  return {
    contents: messages.map(({ message }) => message),
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    generationConfig: { maxOutputTokens: REPLY_LIMITS.maxTokens },
    ...(lowered.length
      ? {
          tools: [
            {
              functionDeclarations: lowered.map(({ name, description, input }) => ({
                name,
                description,
                parametersJsonSchema: input,
              })),
            },
          ],
        }
      : {}),
  };
}

function openaiBody(
  provider: ProviderId,
  model: string,
  messages: readonly NativeMessage[],
  tools: readonly ToolDefinition[],
): Record<string, unknown> {
  return {
    model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      ...messages.flatMap(({ message }) => (Array.isArray(message) ? message : [message])),
    ],
    tools: lowerTools(tools, 'openai').tools.map(({ name, description, input }) => ({
      type: 'function',
      function: { name, description, parameters: input },
    })),
    stream: true,
    stream_options: { include_usage: true },
    ...(provider === 'openai'
      ? { max_completion_tokens: REPLY_LIMITS.maxTokens }
      : { max_tokens: REPLY_LIMITS.maxTokens }),
  };
}

function buildProviderBody(
  provider: ProviderId,
  model: string,
  messages: readonly NativeMessage[],
  tools: readonly ToolDefinition[],
): Record<string, unknown> {
  const adapter = PROVIDERS[provider].adapter;
  if (adapter === 'anthropic-messages') return anthropicBody(model, messages, tools);
  if (adapter === 'gemini') return geminiBody(messages, tools);
  return openaiBody(provider, model, messages, tools);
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
  const messages = [...input.nativeMessages, userMessageForPreview(provider, text)];
  const body = buildProviderBody(provider, model, messages, allToolDefinitions());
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
