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
 * follow each other in, the pointer picks Bar, edits two cells, tries Column
 * and Donut, then types a title, subtitle and source through `text.set` on every
 * keystroke. The server render, and the
 * island under reduced motion, on a coarse pointer and before GSAP loads, is
 * that end state, with the build-time SVG (children) until the live chart draws.
 */
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DATA_EDITS, DATA_SAMPLE_CSV, DATA_SCRIPT, dataCopy } from '../../../landing/data';
import { specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  type DemoTiming,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { tabForKey } from '../../shared/tab-keys';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import {
  type DataState,
  type DataTab,
  endData,
  isEndData,
  livePick,
  pickedChart,
  readPaste,
  startData,
  TEXT_FIELDS,
  type TextKey,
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
const TAB_IDS = TABS.map((tab) => tab.id);

/** The data demo island. */
export function DataDemo({ children, timing }: DataDemoProps) {
  const hydrated = useHydrated();
  const ids = useId();
  const tabId = (tab: DataTab) => `${ids}-tab-${tab}`;
  const panelId = (tab: DataTab) => `${ids}-panel-${tab}`;
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const editCell = useRef(0);
  const [state, setState] = useState<DataState>(endData);
  const reading = useMemo(() => readPaste(state.text), [state.text]);
  const picked = livePick(reading, state.picked);
  const chart = useMemo(
    () =>
      pickedChart(reading, picked, {
        title: state.title,
        subtitle: state.subtitle,
        source: state.source,
      }),
    [reading, picked, state.title, state.subtitle, state.source],
  );
  const spec = useMemo(() => (chart?.ok ? specFor(chart.project) : null), [chart]);
  const live = useLiveChart(host, spec, { label: 'data demo' });

  const update = (change: Partial<DataState>) => setState((before) => ({ ...before, ...change }));
  // Keep text during cell edits, including temporarily nonnumeric cells.
  // Different column names in a readable paste start a new chart.
  const setText = (text: string) => {
    const next = readPaste(text);
    const fields = next.kind === 'read' ? next.columns.map(({ field }) => field) : null;
    setState((before) => {
      const changedColumns =
        fields !== null && JSON.stringify(before.lastFields) !== JSON.stringify(fields);
      return {
        ...before,
        text,
        lastFields: fields ?? before.lastFields,
        ...(changedColumns ? { picked: null, title: '', subtitle: '', source: '' } : {}),
      };
    });
  };
  const setChartText = (key: TextKey, text: string) => update({ [key]: text });
  const handlers: DemoHandlers = {
    reset: () => {
      editCell.current = 0;
      setState(startData());
    },
    showEnd: () => setState(endData()),
    type: ({ element, text, complete }) => {
      if (element instanceof HTMLTextAreaElement) {
        const cell = DATA_EDITS[editCell.current];
        if (!cell) return;
        setState((before) => ({
          ...before,
          text: before.text
            .split('\n')
            .map((row) => (row.startsWith(`${cell.party},`) ? `${cell.party},${text}` : row))
            .join('\n'),
        }));
        if (complete) editCell.current += 1;
      } else if (element instanceof HTMLInputElement) {
        const field = TEXT_FIELDS.find(({ key }) => element.name === key);
        if (field) setChartText(field.key, text);
      }
    },
    settle: live.settle,
  };
  const moveTab = (event: KeyboardEvent) => {
    const next = tabForKey(TAB_IDS, state.tab, event.key);
    if (next === null) return;
    event.preventDefault();
    update({ tab: next });
    document.getElementById(tabId(next))?.focus();
  };
  const player = useDemoPointer(root as RefObject<HTMLElement | null>, DATA_SCRIPT, handlers, {
    label: 'data',
    timing,
  });
  const showStill = live.state !== 'drawn' && isEndData(state);
  const hasSuggestions = reading.kind === 'read' && reading.suggestions.length > 0;

  const paper = (
    <div className="data-paper">
      {showStill ? <div className="data-still">{children}</div> : null}
      <div
        ref={host}
        className="data-chart"
        data-drawn={live.state === 'drawn' && spec ? '' : undefined}
        data-empty={spec === null && !showStill ? '' : undefined}
      />
      {spec === null && !showStill && hasSuggestions ? (
        <p className="data-note">{dataCopy.chartEmpty}</p>
      ) : null}
      <StillNote failed={live.state === 'failed'} />
    </div>
  );

  return (
    <div ref={root} className="data-demo">
      <div className="data-head">
        <div
          className="data-tabs"
          role="tablist"
          aria-label={dataCopy.tabsLabel}
          onKeyDown={moveTab}
        >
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
      <div className="data-body">
        <PastePanel
          id={panelId('paste')}
          labelledBy={tabId('paste')}
          hidden={state.tab !== 'paste'}
          inert={!hydrated}
          text={state.text}
          reading={reading}
          picked={picked}
          refusal={chart && !chart.ok ? chart.message : null}
          fields={chart?.ok ? state : null}
          chart={paper}
          onText={setText}
          onSample={() => setText(DATA_SAMPLE_CSV)}
          onPick={(next) => update({ picked: next })}
          onField={setChartText}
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
