/** Pure request-context and wire-body builders shared by `send()` and `preview()`. */

import {
  anthropicRequestBody,
  anthropicUserMessage,
} from '@openstudio/assistant/adapters/anthropic-request';
import {
  geminiRequestBody,
  geminiUserMessage,
} from '@openstudio/assistant/adapters/gemini-request';
import {
  openAIChatRequestBody,
  openAIChatUserMessage,
} from '@openstudio/assistant/adapters/openai-chat-request';
import { buildTurnRequest, type HostTool, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import type { NativeMessage, ProviderId } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import {
  type AssistantContext,
  buildAssistantContext,
  type ColumnSummary,
  ROW_LIMITS,
  renderContext,
} from '@openstudio/core/assistant/context';
import { type AssistantTool, editorAssistantTools } from '@openstudio/core/assistant/tools';
import type { StudioProject } from '@openstudio/core/project';
import { optionalChartRef } from '../shared/optional-chart-ref';
import { REVISION_PRIVACY_COPY } from './assistant-copy';
import type { Connection, SendContext, SentPreview } from './assistant-session';
import { outputCeiling } from './model-choice';
import { replyMode } from './open-data-revision';

/** Inputs needed to build the "See what is sent" preview without any API key. */
export interface PreviewRequest {
  tools?: AssistantTool[];
  renderChart?: HostTool;
  project: StudioProject;
  sendRows: boolean;
  /** Whether this member accepted the chart's current OpenData source. */
  sourceAccepted?: boolean;
  connection: Connection;
  nativeMessages: readonly NativeMessage[];
  request: string;
  context?: SendContext;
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
  sourceAccepted = false,
): { built: AssistantContext; text: string } {
  const selected = optionalChartRef(context?.selected) ?? undefined;
  const built = buildAssistantContext(project, {
    sendRows,
    sourceAccepted,
    ...(selected === undefined ? {} : { selected }),
    ...(context?.checks === undefined ? {} : { checks: context.checks }),
  });
  const rendered = renderContext(built);
  const accepted = context?.continuation
    ? `\n\nThe data change is complete: ${context.continuation.rows} rows and ${context.continuation.columns} columns are in the chart. Edit the chart with them.`
    : '';
  const trimmed = request.trim();
  const text = trimmed
    ? `${rendered}${accepted}\n\nAuthor request:\n${trimmed}`
    : rendered + accepted;
  return { built, text };
}

/** The provider and model the next request goes to, or null before any provider is chosen. */
function previewTarget(connection: Connection): { provider: ProviderId; model: string } | null {
  if (connection.state === 'connected') {
    return { provider: connection.key.provider, model: connection.model };
  }
  // While a key is checked the model is not settled yet, so the body carries an empty one.
  if (connection.state === 'checking') return { provider: connection.provider, model: '' };
  return null;
}

/** Builds the wire body exactly as the provider's adapter sends it, without the SDK. */
function wireBody(
  provider: ProviderId,
  model: string,
  nativeMessages: readonly NativeMessage[],
  text: string,
  mode: ReturnType<typeof replyMode>,
  { tools = editorAssistantTools(), renderChart }: PreviewRequest,
  maxOutputTokens?: number,
): Record<string, unknown> {
  const adapter = PROVIDERS[provider].adapter;
  if (adapter === 'anthropic-messages') {
    const messages = [...nativeMessages, anthropicUserMessage(text)];
    return anthropicRequestBody(
      buildTurnRequest(
        { mode, model, system: SYSTEM_PROMPT, tools, renderChart, maxOutputTokens },
        messages,
      ),
    );
  }
  if (adapter === 'gemini') {
    const messages = [...nativeMessages, geminiUserMessage(provider, text)];
    return geminiRequestBody(
      buildTurnRequest(
        { mode, model, system: SYSTEM_PROMPT, tools, renderChart, maxOutputTokens },
        messages,
      ),
    );
  }
  const messages = [...nativeMessages, openAIChatUserMessage(provider, text)];
  return openAIChatRequestBody(
    buildTurnRequest(
      { mode, model, system: SYSTEM_PROMPT, tools, renderChart, maxOutputTokens },
      messages,
    ),
    provider,
  );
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
  if (built.preparationProblem) return 'Not sent.';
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
    input.sourceAccepted,
  );
  const target = previewTarget(input.connection);
  const parts = [
    {
      label: 'Your words',
      text: input.nativeMessages.length
        ? 'This conversation so far, and the request you are writing'
        : 'The request you are writing',
    },
    {
      label: 'The chart',
      text: built.preparationProblem ?? 'Its settings: type, title, colors, axes, labels and notes',
    },
    {
      label: 'Columns',
      text: built.columns.length ? built.columns.map(summarizeColumn).join('; ') : 'None',
    },
    { label: 'Rows', text: summarizeRows(input.project, built, input.sendRows) },
    { label: 'Tools', text: 'Every edit it can make, described so the model can call it' },
  ];
  if (input.renderChart)
    parts.push({
      label: 'Chart images',
      text: 'The model can request a PNG or SVG during this reply, including visible labels and values.',
    });
  const mode = replyMode(input.project, input.context);
  if (mode === 'opendata-edit')
    parts.push({
      label: 'OpenData',
      text: REVISION_PRIVACY_COPY,
    });
  if (target === null) return { parts };
  const body = wireBody(
    target.provider,
    target.model,
    input.nativeMessages,
    text,
    mode,
    input,
    outputCeiling(input.connection),
  );
  return { parts, body: JSON.stringify(body, null, 2) };
}
