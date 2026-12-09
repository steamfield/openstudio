/**
 * The maps walkthrough's state, live map and handlers. The US states load when the island
 * hydrates; every way the island shows a state (a chapter's start or result, the end) waits for
 * them first, so the panel it measures and the map it shows are always the real ones. The map
 * draws through `mountVisualization`, as the editor and embeds draw it, and not for the states the
 * island only measures.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  type DemoCheckpoint,
  type DemoScript,
  type DemoTiming,
  playCalls,
  useDemo,
  useDemoProject,
  useLiveChart,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import {
  type OperationCall,
  runOperation,
  type StudioProject,
  specFor,
} from '../../../lib/studio-demo';
import type { LoadedGeography } from '../../../lib/studio-map';
import { loadedStates, loadStates } from './maps-boundaries';
import { MapsPanel } from './maps-panels';
import { mapOf, mapsContext, matchCounts, start } from './maps-project';
import {
  CHOOSE_MAP,
  MAPS_END_CALLS,
  MAPS_END_UI,
  MAPS_ID,
  MAPS_SCRIPT,
  STEPS,
  USE_MEANT,
} from './maps-script';
import { END_UI, type MapsUi, START_UI, uiFromCheckpoint } from './maps-ui';

export type MakeAMapOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};

const context = () => mapsContext(loadedStates());
/** The end state once the states have loaded; the table until then, which nobody sees. */
const end = () => {
  const states = loadedStates();
  return states ? playCalls(start(), MAPS_END_CALLS, mapsContext(states)) : start();
};
const END: DemoCheckpoint = { calls: MAPS_END_CALLS, ui: MAPS_END_UI };
const CONTINUOUS: OperationCall = { name: 'map.setColorScale', input: { mode: 'continuous' } };
const SIZES = { host: { narrow: 360, wide: 460 }, drawn: { narrow: 360, wide: 460 } };

/** Runs `show` once the US states have loaded: at once when they already have. */
function withStates<T>(show: () => T): T | Promise<T> {
  return loadedStates() ? show() : loadStates().then(show);
}

/** The US states, loaded once the island has mounted, and whether the load failed. */
function useStates(): { states: LoadedGeography | null; failed: boolean } {
  const [states, setStates] = useState(loadedStates);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (states) return;
    let current = true;
    loadStates().then(
      (loaded) => {
        if (current) setStates(loaded);
      },
      (error: unknown) => {
        console.error('The maps walkthrough could not load the US states boundaries.', error);
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [states]);
  return { states, failed };
}

/**
 * The spec the live chart draws: the one it mounted with until the island has measured its panel,
 * then `spec`. To measure, the island shows chapter 1's start and every chapter's result once,
 * unseen, and ends on the end state (`measured`); a map draw is the walkthrough's costliest work, so
 * the chart skips the states nobody sees.
 */
function useChartSpec<T>(spec: T, measured: boolean): T {
  const [mounted] = useState(spec);
  return measured ? spec : mounted;
}

/** The picker's count for US states over `project`'s table, from a dry run of the choice. */
function pickerCount(project: StudioProject, states: LoadedGeography | null): string | null {
  if (!states) return null;
  const chosen = runOperation(project, CHOOSE_MAP, mapsContext(states));
  const map = chosen.ok ? mapOf(chosen.project) : null;
  if (!map) return null;
  const { matched, places } = matchCounts(map);
  return `${matched} of ${places} match`;
}

export function useMakeAMap({
  label = MAPS_ID,
  autoplay = false,
  timing,
  script = MAPS_SCRIPT,
}: MakeAMapOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const { states, failed } = useStates();
  const [ui, setUi] = useState<MapsUi>(END_UI);
  const [measured, setMeasured] = useState(false);
  const project = useDemoProject({
    start,
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const spec = useMemo(
    () => ({ ...specFor(project.project), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, useChartSpec(spec, measured), {
    label: 'docs maps',
    waitForEntrance: false,
  });
  const restore = (checkpoint: DemoCheckpoint) =>
    withStates(async () => {
      await project.applyCheckpoint(checkpoint);
      flushSync(() => setUi(uiFromCheckpoint(checkpoint.ui)));
    });
  const showEnd = () =>
    withStates(() => {
      project.showEnd();
      setUi(END_UI);
      setMeasured(true);
    });
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        setUi(START_UI);
      },
      showEnd: () => void showEnd(),
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: MAPS_ID, label, autoplay, timing },
  );
  const count = useMemo(
    () => (ui.picker ? pickerCount(project.project, states) : null),
    [ui.picker, project.project, states],
  );
  const drawn = live.state === 'drawn';
  const chart = (
    <div className="demo-stage relative">
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        {/* OpenChart's base layer sizes a map root to 100% of its parent, which outranks
            .demo-chart's layered height; inline, the host keeps the fixed height. */}
        <div
          ref={host}
          className="demo-chart demo-live"
          style={{ height: 'var(--demo-host-height)' }}
          data-drawn={drawn ? '' : undefined}
        />
      </div>
    </div>
  );
  const panel = (
    <div className="h-128 overflow-hidden">
      <MapsPanel
        project={project.project}
        ui={ui}
        undo={project.undoLabel}
        pickerCount={count}
        actions={{
          onUi: setUi,
          onUndo: project.undo,
          onTile: (id) => {
            if (id === 'choropleth' && !mapOf(project.project)) setUi({ ...ui, picker: true });
            if (id === 'table')
              project.apply({ name: 'chartType.choose', input: { type: 'table' } });
          },
          onUseStates: () => {
            project.apply(CHOOSE_MAP);
            setUi({ tab: 'chart-type', picker: false });
          },
          onUseMeant: () => project.apply(USE_MEANT),
          onMode: (mode) => project.apply(mode === 'stepped' ? STEPS : CONTINUOUS),
        }}
      />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </div>
  );
  return {
    sizes: SIZES,
    rootRef,
    player,
    panel,
    chart,
    chartFailed: failed || live.state === 'failed',
    showEnd: async () => {
      await showEnd();
    },
    showStart: async (index: number) => restore(MAPS_SCRIPT[index].checkpoint),
    showResult: async (index: number) => restore(chapterResult(MAPS_SCRIPT, END, index)),
  };
}
