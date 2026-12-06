/**
 * The agents section's island (client:visible): a scripted five-turn assistant
 * session in `AgentDemo`'s chat layout, with the full controls (play, a jump
 * button per turn, Next, speed), beside one live chart. The chart shows the
 * state of the turn the controller's view is in, read from the view on every
 * render, so jumping back restores the earlier chart.
 *
 * The server and the first client render show the finished session through
 * `StaticTranscript` beside the build-time SVG (the children), which is also
 * what readers without JavaScript see. Stacked playback keeps that chart visible
 * until the import produces its first result. Under reduced motion the island keeps
 * the finished transcript and draws the last chart live, with no clock running.
 */

import { AgentDemo, StaticTranscript } from '@steamfield/ui/react/agent-demo';
import type { DemoView } from '@steamfield/ui/sequencer';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { DemoStill, reportDemo, STACKED_QUERY, useMediaQuery, useMotionGate } from '../../../demo';
import { AGENTS_DEMO_ID } from '../../../landing/agents';
import { AgentChart } from './AgentChart';
import { buildAgentSession, type SessionBody } from './agent-session';
import { changeInView } from './session-view';
import { AGENTS_LABELS, AGENTS_TIMING, AGENTS_TOOLS, renderSessionBody } from './transcript-parts';
import './agents.css';

const session = buildAgentSession();
const lastState = session.turns.at(-1)?.end ?? null;

type AgentsDemoProps = {
  /** The last turn's chart as build-time SVG (an Astro slot), for the server render. */
  children?: ReactNode;
};

/** The completed transcript fills the waiting pane until its first live message. */
function FinishedTranscript() {
  return (
    <DemoStill>
      <StaticTranscript
        script={session.script}
        tools={AGENTS_TOOLS}
        labels={AGENTS_LABELS}
        renderToolBody={renderSessionBody}
      />
    </DemoStill>
  );
}

/** The finished session: the whole transcript beside the last chart. */
function FinishedSession({ children }: { children?: ReactNode }) {
  return (
    <div className="agents-session">
      <div className="agents-shell-header" aria-hidden="true" inert>
        <button type="button" tabIndex={-1} disabled>
          Play
        </button>
        <span>1 · 2 · 3 · 4 · 5</span>
        <span>Next　1×</span>
      </div>
      <FinishedTranscript />
      <div className="agents-shell-composer" aria-hidden="true" inert>
        <span>Ask the assistant</span>
        <span>Enter</span>
      </div>
      <div data-part="stage">
        <AgentChart state={lastState} restingUndo={lastState?.undo ?? null}>
          {children}
        </AgentChart>
      </div>
    </div>
  );
}

/** The chat beside the chart, and the fallback when nothing may play. */
export function AgentsDemo({ children }: AgentsDemoProps) {
  const { hydrated, motion } = useMotionGate();
  const stacked = useMediaQuery(STACKED_QUERY, false);
  const stage = (view: DemoView<SessionBody>) => (
    <AgentChart
      state={changeInView(session, view) ?? (stacked ? lastState : null)}
      restingUndo={lastState?.undo ?? null}
    >
      {stacked ? children : null}
    </AgentChart>
  );
  const root = useRef<HTMLDivElement>(null);
  // Marks the pane as waiting while the live transcript has no entries. CSS could read that with
  // :has(:empty), but iPhones left the transcript hidden after its first entry arrived.
  useLayoutEffect(() => {
    const demo = root.current;
    if (!demo || !motion) return;
    const mark = () => {
      const turns = demo.querySelector(
        '.agents-session > [data-part="transcript"] > [data-part="turns"]',
      );
      demo.toggleAttribute('data-waiting', turns?.childElementCount === 0);
    };
    mark();
    const watching = new MutationObserver(mark);
    watching.observe(demo, { childList: true, subtree: true });
    return () => {
      watching.disconnect();
      demo.removeAttribute('data-waiting');
    };
  }, [motion]);
  return (
    <div ref={root} className="agents-demo">
      {motion ? (
        <>
          <AgentDemo
            className="agents-session"
            script={session.script}
            controls="full"
            beforeStart={stacked ? 'final' : 'start'}
            timing={AGENTS_TIMING}
            tools={AGENTS_TOOLS}
            labels={AGENTS_LABELS}
            renderToolBody={renderSessionBody}
            stage={stage}
            onComplete={() => reportDemo(AGENTS_DEMO_ID, { kind: 'done' })}
          />
          {stacked ? (
            <div className="agents-start-transcript">
              <FinishedTranscript />
            </div>
          ) : null}
        </>
      ) : (
        <FinishedSession>{!hydrated || stacked ? children : null}</FinishedSession>
      )}
    </div>
  );
}
