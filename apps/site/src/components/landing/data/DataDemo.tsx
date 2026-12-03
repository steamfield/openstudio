/**
 * The data section's island: two tabs, Paste a table and Search public data.
 * The paste box runs core's import reader on whatever is in it, shows the
 * column types it found and the chart types core suggests for them, and a
 * pick runs `chartType.choose` and draws the chart through
 * `mountVisualization`. A first pick mounts the chart, so OpenChart's own
 * entrance plays; a later pick updates it in place.
 *
 * The pointer player plays the data script once the section has entered
 * (src/landing/data.ts): the sample lands in the box at once, the suggestions
 * follow each other in, and the pointer picks Bar. The server render, and the
 * island under reduced motion, on a coarse pointer and before GSAP loads, is
 * that end state, with the build-time SVG (children) until the live chart draws.
 */
import { type ReactNode, type RefObject, useId, useMemo, useRef, useState } from 'react';
import { DATA_SAMPLE_CSV, DATA_SCRIPT, dataCopy } from '../../../landing/data';
import { specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  type DemoTiming,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../desk/use-live-chart';
import {
  type DataState,
  type DataTab,
  endData,
  isEndData,
  pickedChart,
  readPaste,
  startData,
} from './data-state';
import { PastePanel } from './PastePanel';
import { SearchPanel } from './SearchPanel';
import './data.css';

export type DataDemoProps = {
  /** The end state's chart drawn at build time, shown until the live chart draws. */
  children?: ReactNode;
  /** The pointer's pace; the landing page's by default. Keep its identity across renders. */
  timing?: Partial<DemoTiming>;
};

const TABS: readonly { id: DataTab; name: string }[] = [
  { id: 'paste', name: dataCopy.pasteTab },
  { id: 'search', name: dataCopy.searchTab },
];

/** The data demo island. */
export function DataDemo({ children, timing }: DataDemoProps) {
  const hydrated = useHydrated();
  const ids = useId();
  const tabId = (tab: DataTab) => `${ids}-tab-${tab}`;
  const panelId = (tab: DataTab) => `${ids}-panel-${tab}`;
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<DataState>(endData);
  const reading = useMemo(() => readPaste(state.text), [state.text]);
  const chart = useMemo(() => pickedChart(reading, state.picked), [reading, state.picked]);
  const spec = useMemo(() => (chart?.ok ? specFor(chart.project) : null), [chart]);
  const live = useLiveChart(host, spec, 'data demo');

  const update = (change: Partial<DataState>) => setState((before) => ({ ...before, ...change }));
  const setText = (text: string) =>
    setState((before) => ({ ...before, text, picked: keepPick(text, before.picked) }));
  const handlers: DemoHandlers = {
    reset: () => setState(startData()),
    showEnd: () => setState(endData()),
    settle: live.settle,
  };
  const player = useDemoPointer(root as RefObject<HTMLElement | null>, DATA_SCRIPT, handlers, {
    label: 'data',
    timing,
  });
  const showStill = live.state !== 'drawn' && isEndData(state);

  const paper = (
    <div className="data-paper">
      {showStill ? <div className="data-still">{children}</div> : null}
      <div
        className="data-figure"
        style={live.height === null ? undefined : { minHeight: `${live.height}px` }}
      >
        <div
          ref={host}
          className="data-chart"
          data-drawn={live.state === 'drawn' && spec ? '' : undefined}
        />
      </div>
      {spec === null && !showStill ? <p className="data-note">{dataCopy.chartEmpty}</p> : null}
      <StillNote failed={live.state === 'failed'} />
    </div>
  );

  return (
    <div ref={root} className="data-demo">
      <div className="data-head">
        <div className="data-tabs" role="tablist" aria-label={dataCopy.tabsLabel}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              id={tabId(tab.id)}
              type="button"
              role="tab"
              className="data-tab"
              aria-selected={tab.id === state.tab}
              aria-controls={panelId(tab.id)}
              tabIndex={tab.id === state.tab ? 0 : -1}
              onClick={() => update({ tab: tab.id })}
            >
              {tab.name}
            </button>
          ))}
        </div>
        <DemoControl player={player} />
      </div>
      <div className="data-body" inert={!hydrated}>
        <PastePanel
          id={panelId('paste')}
          labelledBy={tabId('paste')}
          hidden={state.tab !== 'paste'}
          text={state.text}
          reading={reading}
          picked={state.picked}
          refusal={chart && !chart.ok ? chart.message : null}
          chart={paper}
          onText={setText}
          onSample={() => setText(DATA_SAMPLE_CSV)}
          onPick={(picked) => update({ picked })}
        />
        <SearchPanel
          id={panelId('search')}
          labelledBy={tabId('search')}
          hidden={state.tab !== 'search'}
          query={state.query}
          onQuery={(query) => update({ query })}
        />
      </div>
      <DemoPointer player={player} />
    </div>
  );
}

/** The pick, kept while the new text still suggests it; otherwise none. */
function keepPick(text: string, picked: DataState['picked']): DataState['picked'] {
  const reading = readPaste(text);
  if (picked === null || reading.kind !== 'read') return null;
  return reading.suggestions.some((entry) => entry.type === picked) ? picked : null;
}
