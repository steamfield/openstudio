/**
 * The data section's island: two tabs, Paste a table and Search public data.
 * The paste box runs core's import reader on whatever is in it, shows the
 * column types it found and the chart types core suggests for them, and a
 * pick runs `chartType.choose` and draws the chart through
 * `mountVisualization`. A first pick mounts the chart, so OpenChart's own
 * entrance plays; a later pick updates it in place.
 *
 * The pointer player plays the data script once the section has entered,
 * watching the chart stage while stacked (src/landing/data.ts): the sample lands in the box at once, the suggestions
 * follow each other in, the pointer picks Bar, edits two cells, tries Column
 * and Donut, then types a title, subtitle and source through `text.set` on every
 * keystroke. The server render, and the
 * island under reduced motion and before GSAP loads, is
 * that end state, with the build-time SVG (children) until the live chart draws.
 * A stacked run starts with the sample and a Bar chart, keeping its controls filled.
 */
import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from 'react';
import {
  DATA_EDITS,
  DATA_PHONE_HEIGHT,
  DATA_SAMPLE_CSV,
  DATA_SCRIPT,
  DATA_STILLS,
  dataCopy,
} from '../../../landing/data';
import { specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPlaybar,
  DemoPointer,
  type DemoTiming,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { type TabEntry, Tabs, useTabIds } from '../../shared/Tabs';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { PHONE_QUERY, STACKED_QUERY, useMediaQuery } from '../../shared/use-media-query';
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

/** The data island's still and playback pace. */
export type DataDemoProps = {
  /** The end state's chart drawn at build time, shown until the live chart draws. */
  children?: ReactNode;
  /** The pointer's pace; the landing page's by default. Keep its identity across renders. */
  timing?: Partial<DemoTiming>;
};

/** The smaller phone still shares its paper width with the measured desktop stills. */
export const DATA_PHONE_STILL = { ...DATA_STILLS[1], height: 500 };

const PAPER_STYLE: CSSProperties & Record<`--data-${string}`, string> = {
  '--data-phone-height': `${DATA_PHONE_HEIGHT}px`,
  '--data-chart-width': `${DATA_PHONE_STILL.width}px`,
  '--data-chart-height': `${DATA_PHONE_STILL.height}px`,
};

const TABS: readonly TabEntry<DataTab>[] = [
  { id: 'paste', name: dataCopy.pasteTab },
  { id: 'search', name: dataCopy.searchTab },
];

/** The data demo island. */
export function DataDemo({ children, timing }: DataDemoProps) {
  const hydrated = useHydrated();
  const ids = useTabIds<DataTab>();
  const root = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const docked = useMediaQuery(STACKED_QUERY, false);
  const phone = useMediaQuery(PHONE_QUERY, false);
  const host = useRef<HTMLDivElement>(null);
  const editCell = useRef(0);
  const [state, setState] = useState<DataState>(endData);
  // The server and the completed run hold the same room until the reader edits.
  const [reserveSpace, setReserveSpace] = useState(true);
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
  const spec = useMemo(
    () =>
      chart?.ok
        ? specFor(
            chart.project,
            phone || (docked && reserveSpace) ? { chromeLayout: 'subtract' } : {},
          )
        : null,
    [chart, docked, phone, reserveSpace],
  );
  const live = useLiveChart(host, hydrated ? spec : null, { label: 'data demo' });

  const update = (change: Partial<DataState>) => {
    if (!player.playing) setReserveSpace(false);
    setState((before) => ({ ...before, ...change }));
  };
  // Keep text during cell edits, including temporarily nonnumeric cells.
  // Different column names in a readable paste start a new chart.
  const setText = (text: string) => {
    if (!player.playing) setReserveSpace(false);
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
      setReserveSpace(true);
      setState(
        docked
          ? {
              ...endData(),
              text: DATA_SAMPLE_CSV,
              picked: 'bar',
              title: '',
              subtitle: '',
              source: '',
            }
          : startData(),
      );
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
  const player = useDemoPointer(root, DATA_SCRIPT, handlers, {
    label: 'data',
    dock: { stageRef, docked },
    timing,
  });
  const showStill = live.state !== 'drawn' && (docked || isEndData(state));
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
    <div
      ref={root}
      className="data-demo"
      style={PAPER_STYLE}
      data-reserving={reserveSpace ? '' : undefined}
    >
      <div className="data-head">
        <Tabs
          tabs={TABS}
          selected={state.tab}
          onSelect={(tab) => update({ tab })}
          label={dataCopy.tabsLabel}
          ids={ids}
          className="data-tabs"
          tabClassName="data-tab"
        />
        {!player.docked ? <DemoControl player={player} /> : null}
      </div>
      <div className="data-body">
        <PastePanel
          id={ids.panel('paste')}
          labelledBy={ids.tab('paste')}
          hidden={state.tab !== 'paste'}
          inert={!hydrated}
          text={state.text}
          reading={reading}
          picked={picked}
          refusal={chart && !chart.ok ? chart.message : null}
          fields={chart?.ok ? state : null}
          chart={paper}
          stageRef={stageRef}
          playbar={<DemoPlaybar player={player} />}
          reserveSuggestions={
            player.docked && reserveSpace && (player.status !== 'done' || reading.kind === 'read')
          }
          onText={setText}
          onSample={() => setText(DATA_SAMPLE_CSV)}
          onPick={(next) => update({ picked: next })}
          onField={setChartText}
        />
        <SearchPanel
          id={ids.panel('search')}
          labelledBy={ids.tab('search')}
          hidden={state.tab !== 'search'}
          query={state.query}
          onQuery={(query) => update({ query })}
        />
      </div>
      <DemoPointer player={player} />
    </div>
  );
}
