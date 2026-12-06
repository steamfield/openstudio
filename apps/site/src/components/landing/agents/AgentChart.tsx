/**
 * The chart beside the agents demo's chat and the Undo line under it. Before
 * the island hydrates it shows the build-time SVG it is given as children;
 * after that the shared live chart draws each turn's project into its host
 * once the frame's entrance ends, redrawing in place so each change plays
 * OpenChart's own transition (a table after a chart mounts fresh).
 */
import { type ReactNode, useMemo, useRef } from 'react';
import { specFor } from '../../../lib/studio-demo';
import { undoText } from '../../shared/UndoButton';
import { useLiveChart } from '../../shared/use-live-chart';
import { STACKED_QUERY, useMediaQuery } from '../../shared/use-media-query';
import type { ChangeState } from './agent-session';
import { stackedSpec } from './stacked-spec';

/** The chart's accessible name, which says what it is beside. */
export const CHART_LABEL = 'Chart the assistant is changing';

/** What the chart area says before the data is in. */
export const WAITING_FOR_DATA = 'The chart appears here once the data is in.';

type AgentChartProps = {
  /** The chart and Undo label to show, or null before the import. */
  state: ChangeState | null;
  /** The completed session’s label sizes the stacked row throughout playback. */
  restingUndo: string | null;
  /** The session's last chart as build-time SVG, shown until the island hydrates. */
  children?: ReactNode;
};

/** The still or the live chart, then "Undo: <label>" or "Nothing to undo yet". */
export function AgentChart({ state, restingUndo, children }: AgentChartProps) {
  const host = useRef<HTMLDivElement>(null);
  const project = state?.project ?? null;
  const stacked = useMediaQuery(STACKED_QUERY, false);
  const spec = useMemo(
    () => (project ? (stacked ? stackedSpec(project) : specFor(project)) : null),
    [project, stacked],
  );
  const live = useLiveChart(host, spec, { label: 'agents demo' });
  const showStill = Boolean(children) && state !== null && live.state !== 'drawn';
  return (
    <div className="agents-stage">
      <figure className="agents-figure" aria-label={CHART_LABEL}>
        {showStill ? <div className="agents-chart">{children}</div> : null}
        <div
          className="agents-chart"
          ref={host}
          hidden={!state || (showStill && !stacked)}
          data-loading={showStill ? '' : undefined}
        />
        {state ? null : <p className="agents-waiting">{WAITING_FOR_DATA}</p>}
      </figure>
      <p className="agents-undo" data-resting-undo={stacked ? undoText(restingUndo) : undefined}>
        {stacked ? <span>{undoText(state?.undo ?? null)}</span> : undoText(state?.undo ?? null)}
      </p>
    </div>
  );
}
