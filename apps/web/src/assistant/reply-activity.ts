/** Connects one run's provider events to the chart session that started it. */
import type { ReplyOptions } from '@openstudio/assistant/loop';
import type { Connection } from './assistant-session';
import type { SessionHost } from './session-host';
import { addUsage } from './session-usage';

/** Current round and tool work, timed from the beginning of this reply. */
export interface Activity {
  startedAt: number;
  round: number;
  tool?: string;
}

/** The preview and all reply modes use the same catalog entry. */
export function outputCeiling(connection: Connection) {
  if (connection.state === 'connected')
    return connection.models.find((model) => model.id === connection.model)?.maxOutputTokens;
}

/** Never put a model-supplied tool name or arguments into the live status. */
function task(name: string) {
  switch (name) {
    case 'compute_rows':
      return 'Calculating values';
    case 'suggest_text':
      return 'Drafting suggestions';
    case 'start_candidate':
      return 'Starting a chart';
    case 'find_datasets':
      return 'Searching OpenData';
    case 'describe_dataset':
      return 'Reading dataset details';
    case 'preview_query':
      return 'Previewing query results';
    case 'propose_data':
      return 'Preparing the data plan';
    case 'map_setGeography':
      return 'Loading map boundaries';
    case 'chartType_choose':
      return 'Choosing a chart type';
    default:
      return 'Checking a tool call';
  }
}

/** Observes only the current run. A different chart, model or request invalidates late events. */
export function observeReply(
  host: Pick<SessionHost, 'state' | 'notify'>,
  controller: AbortController,
  deliver: ReplyOptions['onEvent'],
) {
  const { state, notify } = host;
  const conversation = state.conversation;
  const startedAt = Date.now();
  const current = () =>
    !state.disposed &&
    state.activeAbort === controller &&
    !controller.signal.aborted &&
    state.conversation === conversation;
  return {
    maxOutputTokens: outputCeiling(state.connection),
    onTurnStart(round: number) {
      if (!current()) return;
      state.activity = { startedAt, round };
      notify();
    },
    onToolStart(name: string) {
      if (!current() || !state.activity) return;
      state.activity = { ...state.activity, tool: task(name) };
      notify();
    },
    onEvent(event) {
      if (!current()) return;
      if (event.type === 'usage') {
        state.usage = addUsage(state.usage, event);
        notify();
      } else deliver(event);
    },
  } satisfies Pick<ReplyOptions, 'maxOutputTokens' | 'onTurnStart' | 'onToolStart' | 'onEvent'>;
}
