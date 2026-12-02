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
  let sql: string | undefined;
  const tools = openDataTools(
    createOpenDataClient(),
    key,
    {
      onStep(sentence) {
        hooks.onStep({ sentence, ...(sql === undefined ? {} : { sql }) });
      },
      onProposal: hooks.onProposal,
    },
    { known: [request.summary] },
  ).map((tool) => ({
    ...tool,
    async run(input: unknown, signal: AbortSignal) {
      sql =
        (tool.definition.name === 'preview_query' || tool.definition.name === 'propose_data') &&
        typeof input === 'object' &&
        input !== null &&
        'sql' in input &&
        typeof input.sql === 'string'
          ? input.sql
          : undefined;
      const outcome = await tool.run(input, signal);
      // describe_dataset has no onStep hook of its own.
      if (tool.definition.name === 'describe_dataset' && outcome.ok)
        hooks.onStep({ sentence: 'Read the dataset details.' });
      return outcome;
    },
  }));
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
