/** A public-data conversation, separate from the chart's edit transcript and candidates. */
import { type ReplyOptions, runReply } from '@openstudio/assistant/loop';
import type { NativeMessage } from '@openstudio/assistant/model-client';
import { createOpenDataClient } from '../opendata/client';
import type { FindDataRequest } from '../opendata/request';
import { openDataTools, type ProposedData } from '../opendata/tools';
import type { FindDataStep } from './assistant-session';

/** Keeps native history and discovered summaries for revisions of one data plan. */
export function createFindDataRun(
  request: FindDataRequest,
  key: string,
  hooks: { onStep(step: FindDataStep): void; onProposal(proposed: ProposedData): void },
) {
  let messages: NativeMessage[] = [];
  const tools = openDataTools(
    createOpenDataClient(),
    key,
    {
      onStep(sentence, sql) {
        hooks.onStep({ sentence, ...(sql === undefined ? {} : { sql }) });
      },
      onProposal: hooks.onProposal,
    },
    { known: [request.summary] },
  );
  return {
    async reply(
      options: Pick<ReplyOptions, 'client' | 'model' | 'project' | 'signal'>,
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
        hostTools: tools,
        tools: [],
        apply: () => ({ ok: false, message: 'Find data before editing the chart.' }),
        sendRows: false,
        onEvent() {},
      });
      if (!options.signal.aborted) messages = result.messages;
      return result;
    },
  };
}
