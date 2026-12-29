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
import {
  buildTurnRequest,
  type HostTool,
  type ReplyOptions,
  SYSTEM_PROMPT,
} from '@openstudio/assistant/loop';
import type { NativeMessage } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import {
  type AssistantContext,
  buildAssistantContext,
  type ColumnSummary,
  renderContext,
} from '@openstudio/core/assistant/context';
import { type AssistantTool, editorAssistantTools } from '@openstudio/core/assistant/tools';
import type { StudioProject } from '@openstudio/core/project';
import { optionalChartRef } from '../shared/optional-chart-ref';
import { REVISION_PRIVACY_COPY } from './assistant-copy';
import type { Connection, SendContext, SentPreview } from './assistant-session';
import { outputCeiling } from './model-choice';
import { replyMode } from './open-data-revision';
import { targetProblem } from './request-target';

/** Inputs needed to build the "See what is sent" preview without any API key. */
export interface PreviewRequest {
  tools?: AssistantTool[];
  candidateMode?: 'candidates' | 'quick-candidates';
  renderChart?: HostTool;
  project: StudioProject;
  sendRows: boolean;
  /** Whether this member accepted the chart's current OpenData source. */
  sourceAccepted?: boolean;
  connection: Connection;
  nativeMessages: readonly NativeMessage[];
  request: string;
  context?: SendContext;
  unfinished?: string;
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
  unfinished?: string,
): { built: AssistantContext; text: string; historyText: string } {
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
  const task = trimmed ? `\n\nAuthor request:\n${trimmed}` : '';
  const historyText = rendered + accepted + task;
  const text = unfinished
    ? `${rendered}${accepted}\n\nThis earlier request is unfinished. Use it only if the author refers to it.\n“${unfinished}”${task}`
    : historyText;
  return { built, text, historyText };
}

/** Builds only the browser POST body, using the same turn as the reply loop. */
export function previewTurn(
  connection: Connection,
  parts: SentPreview['parts'],
  turn: Pick<
    ReplyOptions,
    'mode' | 'system' | 'messages' | 'request' | 'tools' | 'renderChart' | 'hostTools'
  >,
): SentPreview {
  if (connection.state !== 'connected' || !connection.model || !turn.request.trim())
    return { parts };
  const provider = connection.key.provider;
  const adapter = PROVIDERS[provider].adapter;
  const user =
    adapter === 'anthropic-messages'
      ? anthropicUserMessage(turn.request)
      : adapter === 'gemini'
        ? geminiUserMessage(provider, turn.request)
        : openAIChatUserMessage(provider, turn.request);
  const request = buildTurnRequest(
    { ...turn, model: connection.model, maxOutputTokens: outputCeiling(connection) },
    [...turn.messages, user],
  );
  const body = connection.organization
    ? { provider, request }
    : adapter === 'anthropic-messages'
      ? anthropicRequestBody(request)
      : adapter === 'gemini'
        ? geminiRequestBody(request)
        : openAIChatRequestBody(request, provider);
  return { parts, body: JSON.stringify(body, null, 2) };
}

function summarizeColumn(column: ColumnSummary): string {
  if (column.hidden) return `${column.name}, ${column.type}, hidden (name and type only)`;
  if (column.min !== undefined && column.max !== undefined) {
    return `${column.name}, ${column.type}, ${column.min} to ${column.max}`;
  }
  if (column.earliest !== undefined && column.latest !== undefined) {
    return `${column.name}, ${column.type}, ${column.earliest} to ${column.latest}`;
  }
  if (column.valueCount !== undefined) {
    const count = column.values?.length ?? 0;
    const sent = count === column.valueCount ? count : `${count} of ${column.valueCount}`;
    return `${column.name}, ${column.type}, ${sent} category ${column.valueCount === 1 ? 'value' : 'values'}`;
  }
  return `${column.name}, ${column.type}`;
}

function sharedRows(block: AssistantContext['rows']): string {
  if (!block) return 'No rows in this chart.';
  return block.sample
    ? `First ${block.rows.length} of ${block.total} rows.`
    : `All ${block.total} rows.`;
}

function summarizeRows(built: AssistantContext, sendRows: boolean): string {
  if (built.preparationProblem) return 'Not sent.';
  if (!sendRows) return 'Current chart rows: off.';
  const chart = sharedRows(built.rows);
  return built.pointRows ? `${chart} Map points: ${sharedRows(built.pointRows)}` : chart;
}

function sourceSummary(source: NonNullable<AssistantContext['source']>) {
  const { title, datasets, retrievedAt, period, observed } = source;
  return [
    `${title} (${datasets.join(', ')}). Retrieved ${retrievedAt}.`,
    period && `${period}.`,
    observed && `Observed years: ${observed.join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

function chartParts(input: PreviewRequest, built: AssistantContext): SentPreview['parts'] {
  const parts = [
    {
      label: 'Your words',
      text: input.candidateMode
        ? 'Your chart brief'
        : input.nativeMessages.length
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
    { label: 'Rows', text: summarizeRows(built, input.sendRows) },
    { label: 'Tools', text: toolSummary(input) },
  ];
  if (built.source) parts.push({ label: 'Source', text: sourceSummary(built.source) });
  if (built.selected) parts.push({ label: 'Selection', text: built.selected });
  if (built.checks?.length) parts.push({ label: 'Checks', text: built.checks.join(' ') });
  if (input.context?.continuation) {
    const { rows, columns } = input.context.continuation;
    parts.push({
      label: 'Data change',
      text: `Accepted ${rows} rows and ${columns} columns. This reply can only edit the chart.`,
    });
  }
  return parts;
}

function toolSummary(input: PreviewRequest) {
  if (input.candidateMode === 'quick-candidates')
    return 'Chart type and text tools only. No calculations, prior messages or chart images.';
  if (input.candidateMode)
    return 'Chart building tools and calculations. No prior messages or chart images.';
  return 'Available edits and calculations. Results may follow during the reply.';
}

/** Describes a chart turn with the same context and tools as Send or Suggest. */
export function buildSentPreview(input: PreviewRequest): SentPreview {
  const { built, text } = buildTurnMessage(
    input.project,
    input.sendRows,
    input.request,
    input.context,
    input.sourceAccepted,
    input.unfinished,
  );
  const parts = chartParts(input, built);
  const mode = input.candidateMode ?? replyMode(input.project, input.context);
  if (input.renderChart)
    parts.push({
      label: 'Chart images',
      text: 'The model can request a PNG or SVG during this reply, including visible labels and values.',
    });
  if (mode === 'opendata-edit') parts.push({ label: 'OpenData', text: REVISION_PRIVACY_COPY });
  const problem = targetProblem(input.context, input.project);
  if (problem) return { parts: [...parts, { label: 'Selection problem', text: problem }] };
  if (!input.request.trim()) return { parts };
  return previewTurn(input.connection, parts, {
    mode,
    system: SYSTEM_PROMPT,
    messages: input.nativeMessages,
    request: text,
    tools: input.tools ?? editorAssistantTools(),
    renderChart: input.renderChart,
  });
}
