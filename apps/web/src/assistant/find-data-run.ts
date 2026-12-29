/** A public-data conversation, separate from the chart's edit transcript and candidates. */
import { type ReplyOptions, runReply } from '@openstudio/assistant/loop';
import type { NativeMessage } from '@openstudio/assistant/model-client';
import type { StudioProject } from '@openstudio/core/project';
import { createOpenDataClient, type DatasetSummary } from '../opendata/client';
import type { FindDataRequest } from '../opendata/request';
import { openDataTools, type ProposedData } from '../opendata/tools';
import type { Connection, FindDataStep, SentPreview } from './assistant-session';
import { dataQuestion } from './open-data-revision';

/** Keeps native history and discovered summaries for revisions of one data plan. */
export function createFindDataRun(request: FindDataRequest) {
  let messages: NativeMessage[] = [];
  const summaries = new Map<string, DatasetSummary>([[request.summary.ref, request.summary]]);
  return {
    /** The next request of this run. `revision` is a follow-up in the same search. */
    preview(_connection: Connection, _project: StudioProject, _revision?: string): SentPreview {
      return { parts: [] };
    },
    async reply(
      options: Pick<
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
      },
      revision?: string,
    ) {
      const result = await runReply({
        ...options,
        mode: 'find-data',
        system: '',
        messages,
        request: revision ?? dataQuestion(request, options.project()),
        hostTools: openDataTools(
          createOpenDataClient(),
          options.key,
          {
            onStep(sentence, sql, params) {
              options.onStep({
                sentence,
                ...(sql === undefined ? {} : { sql }),
                ...(params?.length ? { params } : {}),
              });
            },
            onProposal(plan) {
              // A metadata lookup must not change the credit for the same source.
              if (request.revision && plan.proposal.dataset === request.dataset) {
                options.onProposal({
                  ...plan,
                  dataset: { ...(plan.dataset ?? request.summary), agency: request.summary.agency },
                });
              } else options.onProposal(plan);
            },
          },
          { summaries },
        ),
        tools: [],
        apply: () => ({ ok: false, message: 'Find data before editing the chart.' }),
        sendRows: false,
      });
      if (!options.signal.aborted) messages = result.messages;
      return result;
    },
  };
}
