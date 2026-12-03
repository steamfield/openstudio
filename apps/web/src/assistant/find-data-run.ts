/** A public-data conversation, separate from the chart's edit transcript and candidates. */
import { type ReplyOptions, runReply } from '@openstudio/assistant/loop';
import type { NativeMessage } from '@openstudio/assistant/model-client';
import { createOpenDataClient, type DatasetSummary } from '../opendata/client';
import type { FindDataRequest } from '../opendata/request';
import { openDataTools, type ProposedData } from '../opendata/tools';
import type { FindDataStep } from './assistant-session';

/** Keeps native history and discovered summaries for revisions of one data plan. */
export function createFindDataRun(request: FindDataRequest) {
  let messages: NativeMessage[] = [];
  const summaries = new Map<string, DatasetSummary>([[request.summary.ref, request.summary]]);
  return {
    async reply(
      options: Pick<ReplyOptions, 'client' | 'model' | 'project' | 'signal'> & {
        key: string;
        onStep(step: FindDataStep): void;
        onProposal(proposed: ProposedData): void;
        onText(delta: string): void;
      },
      revision?: string,
    ) {
      const result = await runReply({
        ...options,
        mode: 'find-data',
        system: '',
        messages,
        request:
          revision ??
          `${request.question}\n\nChosen dataset: ${request.dataset}\n${request.summary.name}`,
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
            onProposal: options.onProposal,
          },
          { summaries },
        ),
        tools: [],
        apply: () => ({ ok: false, message: 'Find data before editing the chart.' }),
        sendRows: false,
        onEvent(event) {
          if (event.type === 'text') options.onText(event.delta);
        },
      });
      if (!options.signal.aborted) messages = result.messages;
      return result;
    },
  };
}
