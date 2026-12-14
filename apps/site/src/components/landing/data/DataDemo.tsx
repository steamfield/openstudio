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
  bindField,
  DemoControl,
  type DemoHandlers,
  DemoPlaybar,
  DemoPointer,
  type DemoProjectOptions,
  DemoStill,
  type DemoTiming,
  PHONE_QUERY,
  STACKED_QUERY,
  StillNote,
  type TabEntry,
  Tabs,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
  useTabIds,
} from '../../../demo';
import {
  DATA_EDITS,
  DATA_PHONE_HEIGHT,
  DATA_SAMPLE_CSV,
  DATA_SCRIPT,
  DATA_STILLS,
  dataCopy,
} from '../../../landing/data';
import { demoContext, type StudioProject, specFor } from '../../../lib/studio-demo';
import {
  type DataState,
  type DataTab,
  endData,
  endDataProject,
  fieldText,
  isEndData,
  livePick,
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

/** The taller phone still uses the same width as the narrow desktop still. */
export const DATA_PHONE_STILL = { ...DATA_STILLS[1], height: 500 };

/**
 * The compact still for shorter phones, drawn at the paper's inner width on a 375px phone
 * (less the page's and the paper's insets). OpenChart sets the title's size from the width it
 * draws at, so a still drawn wider than the live chart would set a larger title than the live
 * chart that replaces it.
 */
export const DATA_COMPACT_PHONE_STILL = { width: 301, height: DATA_PHONE_HEIGHT };

const PAPER_STYLE: CSSProperties & Record<`--data-${string}`, string> = {
  '--data-wide-height': `${DATA_STILLS[0].height}px`,
  '--data-phone-height': `${DATA_PHONE_HEIGHT}px`,
  '--data-chart-width': `${DATA_PHONE_STILL.width}px`,
  '--data-chart-height': `${DATA_PHONE_STILL.height}px`,
};

const TABS: readonly TabEntry<DataTab>[] = [
  { id: 'paste', name: dataCopy.pasteTab },
  { id: 'search', name: dataCopy.searchTab },
];

// Raw paste and selection are UI state; authored chart edits live in the kit.
type UiState = Pick<DataState, 'tab' | 'text' | 'lastFields' | 'picked' | 'query'> & {
  emptyTitle: boolean;
};
const uiFor = (state: DataState): UiState => ({
  tab: state.tab,
  text: state.text,
  lastFields: state.lastFields,
  picked: state.picked,
  query: state.query,
  emptyTitle: state.title === '',
});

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
  const [state, setState] = useState(() => uiFor(endData()));
  const currentUi = useRef(state);
  const setUi = (next: UiState) => {
    currentUi.current = next;
    setState(next);
  };
  const reading = useMemo(() => readPaste(state.text), [state.text]);
  // A newly readable table starts a fresh project; refused input keeps the last chart text.
  const seed = useRef<StudioProject | null>(null);
  const defaultTitle = useRef(
    reading.kind === 'read' ? (fieldText(reading.project, 'title') ?? '') : '',
  );
  // start reads the current paste's seed, set before reset. This island has no checkpoints.
  const projectOptions = useMemo<DemoProjectOptions>(
    () => ({
      start: () => seed.current ?? endDataProject(),
      end: endDataProject,
      context: () => demoContext('data'),
      fieldCall: (_project, key, text) =>
        TEXT_FIELDS.some((field) => field.key === key)
          ? {
              name: 'text.set',
              input: { key, text: key === 'title' && text === '' ? defaultTitle.current : text },
            }
          : null,
      fieldValue: fieldText,
    }),
    [],
  );
  const project = useDemoProject(projectOptions);
  const fields = {
    title: state.emptyTitle ? '' : (fieldText(project.project, 'title') ?? ''),
    subtitle: fieldText(project.project, 'subtitle') ?? '',
    source: fieldText(project.project, 'source') ?? '',
  };
  // The server and the completed run hold the same room until the reader edits.
  const [reserveSpace, setReserveSpace] = useState(true);
  const picked = livePick(reading, state.picked);
  const spec = useMemo(
    () =>
      picked !== null && !project.refusal
        ? specFor(
            project.project,
            phone || (docked && reserveSpace) ? { chromeLayout: 'subtract' } : {},
          )
        : null,
    [picked, project.project, project.refusal, docked, phone, reserveSpace],
  );
  const live = useLiveChart(host, hydrated ? spec : null, { label: 'data demo' });

  const update = (change: Partial<UiState>) => {
    if (!player.playing) setReserveSpace(false);
    setUi({ ...currentUi.current, ...change });
  };
  const replace = (next: DataState) => {
    const reading = readPaste(next.text);
    seed.current = reading.kind === 'read' ? reading.project : project.project;
    if (reading.kind === 'read') defaultTitle.current = fieldText(reading.project, 'title') ?? '';
    project.reset();
    setUi(uiFor(next));
    if (reading.kind !== 'read') return;
    const pick = livePick(reading, next.picked);
    if (pick !== null) {
      const result = project.apply({ name: 'chartType.choose', input: { type: pick } });
      if (!result.ok) return;
    }
    for (const { key } of TEXT_FIELDS) {
      if (!next[key]) continue;
      const result = project.apply({ name: 'text.set', input: { key, text: next[key] } });
      if (!result.ok) return;
    }
  };
  // Keep text during cell edits, including temporarily nonnumeric cells.
  // Different column names in a readable paste start a new chart.
  const setText = (text: string) => {
    if (!player.playing) setReserveSpace(false);
    const next = readPaste(text);
    const columns = next.kind === 'read' ? next.columns.map(({ field }) => field) : null;
    const before = currentUi.current;
    const changedColumns =
      columns !== null && JSON.stringify(before.lastFields) !== JSON.stringify(columns);
    replace({
      ...before,
      ...fields,
      text,
      lastFields: columns ?? before.lastFields,
      ...(changedColumns ? { picked: null, title: '', subtitle: '', source: '' } : {}),
    });
  };
  const draftField = (key: string, text: string) => {
    if (!player.playing) setReserveSpace(false);
    if (key === 'title') setUi({ ...currentUi.current, emptyTitle: text === '' });
    project.draft(key, text);
  };
  const setChartText = (key: TextKey, text: string) => {
    draftField(key, text);
    project.commit(key);
  };
  const typeField = bindField({ draft: draftField, commit: project.commit }, (element) =>
    element instanceof HTMLInputElement ? element.name : null,
  );
  const handlers: DemoHandlers = {
    reset: () => {
      editCell.current = 0;
      setReserveSpace(true);
      replace(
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
    showEnd: () => {
      project.showEnd();
      setUi(uiFor(endData()));
    },
    type: (typing) => {
      const { element, text, complete } = typing;
      if (element instanceof HTMLTextAreaElement) {
        const cell = DATA_EDITS[editCell.current];
        if (!cell) return;
        setText(
          currentUi.current.text
            .split('\n')
            .map((row) => (row.startsWith(`${cell.party},`) ? `${cell.party},${text}` : row))
            .join('\n'),
        );
        if (complete) editCell.current += 1;
      } else typeField(typing);
    },
    settle: live.settle,
  };
  const player = useDemo(root, DATA_SCRIPT, handlers, {
    id: 'landing/data',
    label: 'data',
    dock: { stageRef, docked },
    timing,
  });
  const showStill = live.state !== 'drawn' && (docked || isEndData({ ...state, ...fields }));
  const hasSuggestions = reading.kind === 'read' && reading.suggestions.length > 0;

  const paper = (
    <div className="data-paper">
      {showStill ? <DemoStill variant="data">{children}</DemoStill> : null}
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
          refusal={project.refusal}
          fields={picked !== null && !project.refusal ? fields : null}
          chart={paper}
          stageRef={stageRef}
          playbar={<DemoPlaybar player={player} />}
          reserveSuggestions={
            player.docked && reserveSpace && (player.status !== 'done' || reading.kind === 'read')
          }
          onText={setText}
          onSample={() => setText(DATA_SAMPLE_CSV)}
          onPick={(next) => {
            if (!player.playing) setReserveSpace(false);
            replace({ ...currentUi.current, ...fields, picked: next });
          }}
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
