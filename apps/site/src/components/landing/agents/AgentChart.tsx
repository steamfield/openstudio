/**
 * The chart beside the agents demo's chat and the Undo line under it. Until
 * the chart may mount (on the server, and until the frame's entrance ends) it
 * shows the build-time SVG it is given as children; after that it draws through
 * `mountVisualization` and redraws in place with `update`, so each change plays
 * OpenChart's own transition. A table and a chart can't share a renderer, so a
 * change of kind mounts fresh.
 */
import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import {
  type MountedVisualization,
  mountVisualization,
  type StudioProject,
  specFor,
} from '../../../lib/studio-demo';
import { usePageDark } from '../../shared/page-theme';
import type { ChangeState } from './agent-session';

/** The Undo line before the first change. */
export const NOTHING_TO_UNDO = 'Nothing to undo yet';

/** The chart's accessible name, which says what it is beside. */
export const CHART_LABEL = 'Chart the assistant is changing';

/** What the chart area says before the data is in. */
export const WAITING_FOR_DATA = 'The chart appears here once the data is in.';

type AgentChartProps = {
  /** The chart and Undo label to show, or null before the import. */
  state: ChangeState | null;
  /** Whether the live chart may mount; until then `children` (the still) shows. */
  live: boolean;
  /** The session's last chart as build-time SVG. */
  children?: ReactNode;
};

/**
 * Keeps one visualization in `host` drawing `project`: mounts it, updates it in
 * place, mounts fresh when the kind changes, and destroys it for null.
 */
function useMountedProject(
  host: RefObject<HTMLDivElement | null>,
  project: StudioProject | null,
  dark: boolean,
): void {
  const mounted = useRef<MountedVisualization | null>(null);
  const darkMode: 'force' | 'off' = dark ? 'force' : 'off';
  // Read when a chart mounts; a later change of theme is applied in place below.
  const mountDarkMode = useRef(darkMode);
  mountDarkMode.current = darkMode;

  useEffect(() => {
    const container = host.current;
    if (!container || !project) {
      mounted.current?.destroy();
      mounted.current = null;
      return;
    }
    const spec = specFor(project);
    const kind = 'type' in spec ? spec.type : 'chart';
    if (mounted.current?.kind === kind) {
      mounted.current.update(spec);
      return;
    }
    mounted.current?.destroy();
    mounted.current = mountVisualization(container, spec, {
      darkMode: mountDarkMode.current,
      interaction: 'read',
      reader: false,
      onError: (message) => {
        // Core validated every turn's spec, so a failed draw is a bug worth naming.
        if (message) console.error(`The agents demo chart did not draw: ${message}`);
      },
    });
  }, [host, project]);

  useEffect(() => {
    mounted.current?.setDarkMode(darkMode);
  }, [darkMode]);

  useEffect(
    () => () => {
      mounted.current?.destroy();
      mounted.current = null;
    },
    [],
  );
}

/** The live or still chart, then "Undo: <label>" or "Nothing to undo yet". */
export function AgentChart({ state, live, children }: AgentChartProps) {
  const host = useRef<HTMLDivElement>(null);
  useMountedProject(host, live ? (state?.project ?? null) : null, usePageDark());
  return (
    <div className="agents-stage">
      <figure className="agents-figure" aria-label={CHART_LABEL}>
        {live ? (
          <div className="agents-chart" ref={host} hidden={!state} />
        ) : (
          <div className="agents-chart">{children}</div>
        )}
        {live && !state ? <p className="agents-waiting">{WAITING_FOR_DATA}</p> : null}
      </figure>
      <p className="agents-undo">{state ? `Undo: ${state.undo}` : NOTHING_TO_UNDO}</p>
    </div>
  );
}
