import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  type DemoCheckpoint,
  type DemoHistory,
  type DemoScript,
  DemoStill,
  type DemoTiming,
  startHistory,
  undo as undoHistory,
  undoLabel,
  useDemo,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { assistantReplyLabel } from '../../../lib/studio-agents';
import { staticSvg } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
import {
  ASK_ID,
  ASK_SCRIPT,
  BAR,
  END_CALLS,
  END_UI,
  HIGHLIGHT,
  REQUESTS,
  SORT,
} from './ask-the-assistant';
import { AssistantPanel } from './ask-the-assistant-panels';
import { run, start, stillAlt } from './ask-the-assistant-project';
import { type AssistantUi, uiFromCheckpoint } from './ask-the-assistant-ui';
export type AskOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const END = { calls: END_CALLS, ui: END_UI };
function historyAt(checkpoint: DemoCheckpoint): DemoHistory {
  let history = startHistory(start());
  const calls = checkpoint.calls;
  for (let index = 0; index < calls.length; ) {
    const grouped =
      index === 0 && calls[index]?.name === BAR.name && calls[index + 1]?.name === SORT.name
        ? calls.slice(index, index + 2)
        : calls.slice(index, index + 1);
    const result = run(grouped, history.project);
    history = {
      project: result.project,
      past: [
        ...history.past,
        { project: history.project, label: assistantReplyLabel(result.changes[0]) },
      ],
    };
    index += grouped.length;
  }
  return history;
}
export function useAskTheAssistant({
  label = ASK_ID,
  autoplay = false,
  timing,
  script = ASK_SCRIPT,
}: AskOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const [ui, setUi] = useState<AssistantUi>(() => uiFromCheckpoint(END_UI));
  const [history, setHistory] = useState(() => historyAt(END));
  const id = useId().replace(/[^\w-]/g, '');
  const restore = async (checkpoint: DemoCheckpoint) => {
    flushSync(() => {
      setHistory(historyAt(checkpoint));
      setUi(uiFromCheckpoint(checkpoint.ui));
    });
  };
  const showEnd = () => {
    setHistory(historyAt(END));
    setUi(uiFromCheckpoint(END_UI));
  };
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        setHistory(startHistory(start()));
        setUi(uiFromCheckpoint());
      },
      showEnd,
      paste: ({ text }) => setUi((current) => ({ ...current, request: text })),
      applyCheckpoint: restore,
    },
    { id: ASK_ID, label, autoplay, timing },
  );
  const applyReply = (calls: typeof END_CALLS) => {
    const context = demoContext('ask-reader', () => 1000);
    let project = history.project;
    let firstLabel: string | undefined;
    for (const call of calls) {
      const result = runOperation(project, call, context);
      if (!result.ok) {
        setUi((current) => ({ ...current, notice: result.message }));
        return false;
      }
      firstLabel ??= result.label;
      project = result.project;
    }
    if (!firstLabel) return false;
    setHistory({
      project,
      past: [...history.past, { project: history.project, label: assistantReplyLabel(firstLabel) }],
    });
    return true;
  };
  const send = () => {
    const request = ui.request.trim();
    if (request === REQUESTS[0]) {
      if (!applyReply([BAR, SORT])) return;
      setUi({ turn: 1, request: '', notice: '' });
    } else if (request === REQUESTS[1]) {
      if (!applyReply([HIGHLIGHT])) return;
      setUi({ turn: 2, request: '', notice: '' });
    } else if (request === REQUESTS[3]) setUi({ turn: 5, request: '', notice: '' });
    else
      setUi((current) => ({
        ...current,
        notice: 'This demo plays the sample requests. Try your own request in the editor.',
      }));
  };
  const panel = (
    <AssistantPanel
      ui={ui}
      project={history.project}
      undo={undoLabel(history)}
      onReset={() => {
        setHistory(startHistory(start()));
        setUi(uiFromCheckpoint());
      }}
      onUndo={() => {
        setHistory(undoHistory(history));
        setUi((current) => ({ ...current, turn: 3 }));
      }}
      onRequest={(request) => setUi((current) => ({ ...current, request }))}
      onSend={send}
      onSuggest={() => setUi({ turn: 4, request: '', notice: '' })}
    />
  );
  const chart = (
    <DemoStill>
      <div
        role="img"
        aria-label={stillAlt(history.project)}
        dangerouslySetInnerHTML={{
          __html: staticSvg(history.project, { width: 400, height: 320, idPrefix: `ask-${id}` }),
        }}
      />
    </DemoStill>
  );
  return {
    rootRef,
    player,
    panel,
    chart,
    chartFailed: false,
    showEnd,
    showStart: (index: number) => restore(ASK_SCRIPT[index].checkpoint),
    showResult: (index: number) => restore(chapterResult(ASK_SCRIPT, END, index)),
  };
}
