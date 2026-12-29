/** A public-data conversation, separate from the chart's edit transcript and candidates. */
import { type ReplyOptions, runReply } from '@openstudio/assistant/loop';
import type { NativeMessage } from '@openstudio/assistant/model-client';
import type { StudioProject } from '@openstudio/core/project';
import { createOpenDataClient, type DatasetSummary } from '../opendata/client';
import type { FindDataRequest } from '../opendata/request';
import { openDataTools, type ProposedData } from '../opendata/tools';
import { previewTurn } from './assistant-preview';
import type { Connection, FindDataStep, SentPreview } from './assistant-session';
import { dataQuestion } from './open-data-revision';

type SearchOptions = Pick<
  ReplyOptions,
  | 'client'
  | 'model'
  | 'project'
  | 'signal'
  | 'onEvent'
  | 'onTurnStart'
  | 'onToolStart'
  | 'onToolSettled'
  | 'maxOutputTokens'
> & {
  key: string;
  onStep(step: FindDataStep): void;
  onProposal(proposed: ProposedData): void;
};

function searchHooks(request: FindDataRequest, options: SearchOptions) {
  return {
    onStep(sentence: string, sql?: string, params?: FindDataStep['params']) {
      options.onStep({
        sentence,
        ...(sql === undefined ? {} : { sql }),
        ...(params?.length ? { params } : {}),
      });
    },
    onProposal(plan: ProposedData) {
      // A metadata lookup must not change the credit for the same source.
      if (request.revision && plan.proposal.dataset === request.dataset) {
        options.onProposal({
          ...plan,
          dataset: { ...(plan.dataset ?? request.summary), agency: request.summary.agency },
        });
      } else options.onProposal(plan);
    },
  };
}

function searchParts(request: FindDataRequest, followUp: boolean, history: boolean) {
  const text = history
    ? 'Your follow-up and earlier turns of this review, including any public query previews.'
    : followUp
      ? 'Your follow-up alone. No earlier turns of this review.'
      : request.revision
        ? 'Your data question, saved SQL, dataset names and query parameters.'
        : 'Your question, chosen dataset facts, column names and types.';
  return [
    { label: 'First request', text },
    { label: 'Chart', text: 'No current chart rows, chart images or chat history.' },
    { label: 'Tools', text: 'Search datasets, read metadata, preview a query and propose data.' },
  ];
}

/** Keeps native history and discovered summaries for revisions of one data plan. */
export function createFindDataRun(request: FindDataRequest) {
  let messages: NativeMessage[] = [];
  const summaries = new Map<string, DatasetSummary>([[request.summary.ref, request.summary]]);

  function turn(project: StudioProject, revision?: string, options?: SearchOptions) {
    return {
      mode: 'find-data' as const,
      system: '',
      messages,
      request: revision ?? dataQuestion(request, project),
      hostTools: openDataTools(
        createOpenDataClient(),
        options?.key ?? '',
        options ? searchHooks(request, options) : { onProposal() {} },
        { summaries },
      ),
      tools: [],
    };
  }

  function preview(connection: Connection, project: StudioProject, revision?: string): SentPreview {
    const parts = searchParts(request, !!revision?.trim(), messages.length > 0);
    if (!(revision ?? request.question).trim()) return { parts };
    return previewTurn(connection, parts, turn(project, revision));
  }

  async function reply(options: SearchOptions, revision?: string) {
    const result = await runReply({
      ...options,
      ...turn(options.project(), revision, options),
      apply: () => ({ ok: false, message: 'Find data before editing the chart.' }),
      sendRows: false,
    });
    if (!options.signal.aborted) messages = result.messages;
    return result;
  }
  return { preview, reply };
}
