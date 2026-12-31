/** Places the canvas, step controls and optional assistant in the editor frame. */

import type { TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { type JSX, useEffect, useRef, useState } from 'react';
import { LazySurface } from '../app/LazySurface';
import { OpeningAssistant } from '../assistant/AssistantFrame';
import { useKeyPresent } from '../assistant/key-present';
import { OPENROUTER_CALLBACK_KEY } from '../assistant/keys/openrouter-names';
import { useRevealChanges } from '../assistant/useRevealChanges';
import { CONNECT_CALLBACK } from '../opendata/connect-names';
import { readSessionItem, removeSessionItem, writeSessionItem } from '../shared/session-storage';
import { DataStep, ImportDialog } from '../steps/data';
import { FixPreviewDialog, PublishStep } from '../steps/publish';
import { VisualizeStep } from '../steps/visualize';
import { classes, LoadingSequence, Splitter } from '../ui';
import { onOutsideReload } from './autosave';
import { Canvas } from './Canvas';
import { changeSection } from './change-section';
import { EditorNotice } from './EditorNotice';
import { useEditor } from './EditorProvider';
import { JsonDialog } from './JsonDialog';
import { type FrameLayout, frameLayout, type PanelPlace } from './layout';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { SocialProvider } from './SocialProvider';
import {
  DEFAULT_PANEL_WIDTH,
  type LayoutPrefs,
  MIN_PANEL_WIDTH,
  readLayout,
  useLayoutPrefs,
  writeLayout,
} from './state/browser-settings';
import { TopBar } from './TopBar';
import { useFrameWidth } from './useFrameWidth';

const loadPanel = () => import('../assistant/AssistantPanel');

/** Adapts each committed agent batch to the existing reveal rules without storing a transcript. */
function useOutsideReveal(inspectorShown: boolean): void {
  const { chartId } = useEditor();
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  useEffect(
    () =>
      onOutsideReload((id, batch, project) => {
        if (id !== chartId) return;
        const change = batch.changes.findLast(
          (item) => changeSection(item.operation, project.spec)?.route,
        );
        if (!change) return;
        setEntries([
          {
            role: 'assistant',
            id: crypto.randomUUID(),
            text: '',
            changes: [change],
            status: 'running',
          },
        ]);
      }),
    [chartId],
  );
  useRevealChanges(entries, inspectorShown);
}

/**
 * The editor frame is a full-height grid: the top bar and notice row across,
 * then the canvas between the docked panels, whose sides and widths the author
 * chooses (see `layout.ts`). Below 1024px the window scrolls sideways.
 * The canvas stays mounted across step and dock changes. The Data step lays
 * its body over the hidden canvas, leaving room for an open assistant. Each step has one
 * `main`: the canvas on Visualize and Publish, the Data body on Data.
 */

/** Row 3 holds the canvas, the aside and the Data step. */
const PANEL_ROW = 3;
const FRAME_CLASSES =
  'min-h-0 min-w-desk bg-canvas type-body text-ink ' +
  'grid h-full grid-rows-[auto_auto_minmax(0,1fr)]';
const DATA_CLASSES = 'min-w-0 row-start-3 overflow-auto';
const ASIDE_CLASSES = 'min-w-0 row-start-3 overflow-auto';
// The inspector itself does not scroll: it is a column whose tab row and footer stay fixed while
// the selected tab's body scrolls, so a deep Refine control never carries the tabs offscreen.
const INSPECTOR_CLASSES = 'min-w-0 row-start-3 flex min-h-0 flex-col';

/** A docked panel's rule sits on its desk-facing edge. */
function edgeRule(place: PanelPlace | undefined): string | undefined {
  if (!place) return undefined;
  return place.side === 'left' ? 'border-r border-line-strong' : 'border-l border-line-strong';
}

/** The current step's body: the Data section, or the Visualize or Publish aside. */
function StepBody({ isViewer, layout }: { isViewer: boolean; layout: FrameLayout }): JSX.Element {
  const { route, navigate } = useEditor();
  const place = layout.aside;
  // A hidden or displaced aside stays mounted so its tab and scroll survive.
  const asideProps = {
    hidden: !place,
    style: place ? { gridColumn: place.column } : undefined,
    inert: isViewer,
  };
  if (route.name === 'data')
    return (
      <main className={DATA_CLASSES} style={{ gridColumn: layout.canvasColumn }}>
        <section aria-label="Data" className="h-full" inert={isViewer}>
          <DataStep />
        </section>
      </main>
    );
  if (route.name === 'publish')
    return (
      <aside
        aria-label="Publish"
        className={classes(ASIDE_CLASSES, edgeRule(place))}
        {...asideProps}
      >
        <PublishStep />
      </aside>
    );
  return (
    <aside
      id="inspector"
      aria-label="Inspector"
      className={classes(INSPECTOR_CLASSES, edgeRule(place))}
      {...asideProps}
    >
      <VisualizeStep tab={route.tab} onTabChange={(tab) => navigate({ name: 'visualize', tab })} />
    </aside>
  );
}

/** Keeps the loaded panel mounted while its dock is closed. */
function AssistantDock({
  place,
  loaded,
  onClose,
  inspectorShown,
}: {
  place: PanelPlace | undefined;
  loaded: boolean;
  onClose(): void;
  inspectorShown: boolean;
}): JSX.Element {
  const open = place !== undefined;
  return (
    <div
      id="assistant"
      hidden={!open}
      style={place ? { gridColumn: place.column } : undefined}
      className={classes('min-h-0 min-w-0 row-start-3 overflow-auto bg-canvas', edgeRule(place))}
    >
      {loaded && (
        <LoadingSequence active={open}>
          <LazySurface
            fallback={<OpeningAssistant onClose={onClose} />}
            load={loadPanel}
            props={{ onClose, isOpen: open, inspectorShown }}
          />
        </LoadingSequence>
      )}
    </div>
  );
}

/** The chart whose assistant is open in this tab, so a reload brings the panel back. */
const ASSISTANT_OPEN_KEY = 'openstudio.assistant-open';

function useAssistantDisclosure() {
  const { state, chartId } = useEditor();
  const requestKey = state.assistantRequest?.key;
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [assistantOpen, setAssistantOpen] = useState(
    () =>
      readSessionItem(OPENROUTER_CALLBACK_KEY) !== null ||
      readSessionItem(CONNECT_CALLBACK) !== null ||
      readSessionItem(ASSISTANT_OPEN_KEY) === chartId,
  );
  const [assistantLoaded, setAssistantLoaded] = useState(assistantOpen);
  useEffect(() => {
    if (!requestKey) return;
    setAssistantLoaded(true);
    setAssistantOpen(true);
  }, [requestKey]);
  useEffect(() => {
    if (!assistantOpen) return;
    writeSessionItem(ASSISTANT_OPEN_KEY, chartId);
    // Closing the panel or leaving the chart runs this; a reload doesn't, so only a reload finds it.
    return () => removeSessionItem(ASSISTANT_OPEN_KEY);
  }, [assistantOpen, chartId]);
  const toggleAssistant = () => {
    setAssistantLoaded(true);
    setAssistantOpen((open) => !open);
  };
  return {
    assistantOpen,
    assistantLoaded,
    toggleRef,
    toggleAssistant,
    closeAssistant: () => setAssistantOpen(false),
    onClose: () => {
      setAssistantOpen(false);
      toggleRef.current?.focus();
    },
  };
}

/** Resizes one docked panel; the width is kept for the page while dragging and saved on release. */
function PanelSplitter({
  label,
  place,
  field,
  onLive,
}: {
  label: string;
  place: PanelPlace;
  field: 'assistantWidth' | 'inspectorWidth';
  onLive(change: Partial<LayoutPrefs>): void;
}): JSX.Element {
  return (
    <Splitter
      label={label}
      value={place.width}
      min={MIN_PANEL_WIDTH}
      max={place.maxWidth}
      direction={place.side === 'left' ? 1 : -1}
      edge={place.side === 'left' ? 'right' : 'left'}
      column={place.column}
      row={PANEL_ROW}
      onChange={(width) => onLive({ [field]: width })}
      onCommit={(width) => {
        writeLayout({ [field]: width });
        onLive({ [field]: undefined });
      }}
      onReset={() => {
        // The default can exceed what the other panel leaves; a wider reset would displace it.
        writeLayout({
          [field]: Math.max(MIN_PANEL_WIDTH, Math.min(DEFAULT_PANEL_WIDTH, place.maxWidth)),
        });
        onLive({ [field]: undefined });
      }}
    />
  );
}

/**
 * Brings the inspector back when the author asks for a part of it. A change row whose control is on
 * a Visualize tab shows it, closing the assistant when both don't fit, since the row asked to see
 * that setting. A selected chart part only unhides it: the selection is often context for the
 * assistant, so it never closes the assistant. A change to the data or recipe opens the Data step.
 */
function useRevealOnRequest(showInspector: (makeRoom: boolean) => void): void {
  const { state, spec } = useEditor();
  const marked = state.markedChange;
  const markedOnVisualize =
    marked !== null && changeSection(marked.operation, spec)?.route?.name === 'visualize';
  const revealKey = markedOnVisualize ? marked.key : undefined;
  const selectedPart = state.selectedPart;
  const latestShow = useRef(showInspector);
  latestShow.current = showInspector;
  const firstMark = useRef(true);
  const firstPart = useRef(true);
  useEffect(() => {
    if (firstMark.current) {
      firstMark.current = false;
      return;
    }
    if (revealKey !== undefined) latestShow.current(true);
  }, [revealKey]);
  useEffect(() => {
    if (firstPart.current) {
      firstPart.current = false;
      return;
    }
    if (selectedPart) latestShow.current(false);
  }, [selectedPart]);
}

/** Drops the fields a settled drag cleared, so the stored width shows again. */
function withoutUnset(change: Partial<LayoutPrefs>): Partial<LayoutPrefs> {
  return Object.fromEntries(
    Object.entries(change).filter(([, value]) => value !== undefined),
  ) as Partial<LayoutPrefs>;
}

/** The editor frame: top bar, notice row, the canvas and the current step, and the dialogs. @throws Never. */
export function Shell(): JSX.Element {
  const { route, state } = useEditor();
  const { assistantOpen, assistantLoaded, toggleAssistant, onClose, closeAssistant, toggleRef } =
    useAssistantDisclosure();
  // Start the shared presence read before contextual actions mount.
  useKeyPresent();
  const stored = useLayoutPrefs();
  const [live, setLive] = useState<Partial<LayoutPrefs>>({});
  const prefs = { ...stored, ...withoutUnset(live) };
  const frameWidth = useFrameWidth();
  const layout = frameLayout({ prefs, frameWidth, assistantOpen, step: route.name });
  useOutsideReveal(layout.aside !== undefined && route.name === 'visualize');
  const onLive = (change: Partial<LayoutPrefs>) =>
    setLive((current) => ({ ...current, ...change }));
  const isData = route.name === 'data';
  const isViewer = state.access === 'viewer';
  const showInspector = (makeRoom: boolean) => {
    if (readLayout().inspectorHidden) writeLayout({ inspectorHidden: false });
    if (!makeRoom) return;
    // The assistant gives up its room when both panels don't fit. Measured on Visualize, where the
    // inspector shows, since a change row pressed on the Data step navigates there after this runs.
    const shown = frameLayout({
      prefs: { ...prefs, inspectorHidden: false },
      frameWidth,
      assistantOpen,
      step: 'visualize',
    });
    if (shown.displaced) closeAssistant();
  };
  useRevealOnRequest(showInspector);
  const toggleInspector = () => {
    if (layout.aside) writeLayout({ inspectorHidden: true });
    else showInspector(true);
  };
  return (
    <SocialProvider>
      <div
        className={classes(FRAME_CLASSES, isViewer && 'viewer')}
        style={{ gridTemplateColumns: layout.template }}
      >
        <TopBar
          assistantOpen={assistantOpen}
          onToggleAssistant={toggleAssistant}
          assistantToggleRef={toggleRef}
          inspectorShown={layout.aside !== undefined && route.name === 'visualize'}
          inspectorAvailable={route.name === 'visualize'}
          onToggleInspector={toggleInspector}
          prefs={prefs}
        />
        <div className="min-w-0 col-span-full row-start-2">
          <ReadOnlyNotice />
          <EditorNotice />
        </div>
        <div className="contents" inert={isViewer}>
          <Canvas isHidden={isData} column={layout.canvasColumn} />
        </div>
        <StepBody isViewer={isViewer} layout={layout} />
        <AssistantDock
          place={layout.assistant}
          loaded={assistantLoaded}
          onClose={onClose}
          inspectorShown={layout.aside !== undefined && route.name === 'visualize'}
        />
        {layout.assistant && (
          <PanelSplitter
            label="Resize assistant"
            place={layout.assistant}
            field="assistantWidth"
            onLive={onLive}
          />
        )}
        {layout.aside && (
          <PanelSplitter
            label={route.name === 'publish' ? 'Resize publish panel' : 'Resize inspector'}
            place={layout.aside}
            field="inspectorWidth"
            onLive={onLive}
          />
        )}
        <JsonDialog />
        <ImportDialog />
        <FixPreviewDialog />
      </div>
    </SocialProvider>
  );
}
