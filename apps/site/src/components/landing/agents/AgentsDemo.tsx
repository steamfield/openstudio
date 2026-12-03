/**
 * The agents section's island (client:visible): a scripted five-turn assistant
 * session in `AgentDemo`'s chat layout, with the full controls (play, a jump
 * button per turn, Next, speed), beside one live chart. The chart shows the
 * state of the turn the controller's view is in, read from the view on every
 * render, so jumping back restores the earlier chart.
 *
 * The server and the first client render show the finished session through
 * `StaticTranscript` beside the build-time SVG (the children), which is also
 * what readers without JavaScript see. Under reduced motion the island keeps
 * the finished transcript and draws the last chart live, with no clock running.
 */
import { AgentDemo, StaticTranscript } from '@steamfield/ui/react/agent-demo';
import type { DemoView } from '@steamfield/ui/sequencer';
import { type ReactNode, useRef } from 'react';
import { useHydrated } from '../../shared/use-hydrated';
import { useMediaQuery } from '../../shared/use-media-query';
import { AgentChart } from './AgentChart';
import { buildAgentSession, type SessionBody } from './agent-session';
import { changeInView } from './session-view';
import { AGENTS_LABELS, AGENTS_TIMING, AGENTS_TOOLS, renderSessionBody } from './transcript-parts';
import { useEntranceDone } from './use-entrance-done';
import './agents.css';

const session = buildAgentSession();
const lastState = session.turns.at(-1)?.end ?? null;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

type AgentsDemoProps = {
  /** The last turn's chart as build-time SVG (an Astro slot), for the server render. */
  children?: ReactNode;
};

/** The finished session: the whole transcript beside the last chart. */
function FinishedSession({ live, children }: { live: boolean; children?: ReactNode }) {
  return (
    <div className="agents-session">
      <StaticTranscript
        script={session.script}
        tools={AGENTS_TOOLS}
        labels={AGENTS_LABELS}
        renderToolBody={renderSessionBody}
      />
      <div data-part="stage">
        <AgentChart state={lastState} live={live}>
          {children}
        </AgentChart>
      </div>
    </div>
  );
}

/** The chat beside the chart, and the fallback when nothing may play. */
export function AgentsDemo({ children }: AgentsDemoProps) {
  const frame = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const reduced = useMediaQuery(REDUCED_MOTION, false);
  const entered = useEntranceDone(frame);
  const stage = (view: DemoView<SessionBody>) => (
    <AgentChart state={changeInView(session, view)} live={entered} />
  );
  return (
    <div ref={frame} className="agents-demo">
      {hydrated && !reduced ? (
        <AgentDemo
          className="agents-session"
          script={session.script}
          controls="full"
          beforeStart="start"
          timing={AGENTS_TIMING}
          tools={AGENTS_TOOLS}
          labels={AGENTS_LABELS}
          renderToolBody={renderSessionBody}
          stage={stage}
        />
      ) : (
        <FinishedSession live={hydrated && entered}>{hydrated ? null : children}</FinishedSession>
      )}
    </div>
  );
}
