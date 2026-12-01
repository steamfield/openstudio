/** Places the canvas, step controls and optional assistant in the editor frame. */

import { type JSX, useRef, useState } from 'react';
import { LazySurface } from '../app/LazySurface';
import { useKeyPresent } from '../assistant/key-present';
import { OPENROUTER_CALLBACK_KEY } from '../assistant/keys/openrouter-names';
import { DataStep, ImportDialog } from '../steps/data';
import { FixPreviewDialog, PublishStep } from '../steps/publish';
import { VisualizeStep } from '../steps/visualize';
import { AssistantDisplayContext } from './assistant-display';
import { Canvas } from './Canvas';
import { EditorNotice } from './EditorNotice';
import { useEditor } from './EditorProvider';
import { JsonDialog } from './JsonDialog';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { TopBar } from './TopBar';

const loadPanel = () => import('../assistant/AssistantPanel');

/**
 * The editor frame is a full-height grid: the top bar and notice row across,
 * then the canvas beside a 320px aside. Below 1024px the window scrolls sideways.
 * The canvas stays mounted across step and dock changes. The Data step lays
 * its body over the hidden canvas, leaving room for an open assistant. Each step has one
 * `main`: the canvas on Visualize and Publish, the Data body on Data.
 */

/** Row 3 holds the canvas, the aside and the Data step. */
const FRAME_CLASSES =
  'min-h-0 min-w-desk bg-canvas type-body text-ink ' +
  'grid h-full grid-cols-desk grid-rows-[auto_auto_minmax(0,1fr)]';
const DATA_CLASSES = 'min-w-0 col-start-1 row-start-3 overflow-auto';
const ASIDE_CLASSES = 'min-w-0 col-start-2 row-start-3 overflow-auto border-l border-line-strong';

/** The current step's body: the Data section, or the Visualize or Publish aside. */
function StepBody({
  isViewer,
  assistantOpen,
}: {
  isViewer: boolean;
  assistantOpen: boolean;
}): JSX.Element {
  const { route, navigate } = useEditor();
  const asideClasses = assistantOpen
    ? `${ASIDE_CLASSES} hidden dock:block dock:col-start-3 dock:w-inspector`
    : ASIDE_CLASSES;
  if (route.name === 'data')
    return (
      <main
        className={
          assistantOpen
            ? `${DATA_CLASSES} col-span-1 dock:col-start-2 dock:col-span-2`
            : `${DATA_CLASSES} col-span-2`
        }
      >
        <section aria-label="Data" inert={isViewer}>
          <DataStep />
        </section>
      </main>
    );
  if (route.name === 'publish')
    return (
      <aside aria-label="Publish" className={asideClasses} inert={isViewer}>
        <PublishStep />
      </aside>
    );
  return (
    <aside aria-label="Inspector" className={asideClasses} inert={isViewer}>
      <VisualizeStep tab={route.tab} onTabChange={(tab) => navigate({ name: 'visualize', tab })} />
    </aside>
  );
}

/** Keeps the loaded panel mounted while its dock is closed. */
function AssistantDock({
  open,
  loaded,
  onClose,
}: {
  open: boolean;
  loaded: boolean;
  onClose(): void;
}): JSX.Element {
  return (
    <div
      id="assistant"
      hidden={!open}
      className="min-h-0 min-w-0 col-start-2 row-start-3 overflow-auto border-l border-line-strong bg-canvas dock:col-start-1 dock:w-inspector dock:border-l-0 dock:border-r"
    >
      {loaded && <LazySurface load={loadPanel} props={{ onClose }} />}
    </div>
  );
}

function useAssistantDisclosure() {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [assistantOpen, setAssistantOpen] = useState(
    () => sessionStorage.getItem(OPENROUTER_CALLBACK_KEY) !== null,
  );
  const [assistantLoaded, setAssistantLoaded] = useState(assistantOpen);
  const toggleAssistant = () => {
    setAssistantLoaded(true);
    setAssistantOpen((open) => !open);
  };
  return {
    assistantOpen,
    assistantLoaded,
    toggleRef,
    toggleAssistant,
    onClose: () => {
      setAssistantOpen(false);
      toggleRef.current?.focus();
    },
  };
}

/** The editor frame: top bar, notice row, the canvas and the current step, and the dialogs. @throws Never. */
export function Shell(): JSX.Element {
  const { route, state } = useEditor();
  const [setupVisible, setSetupVisible] = useState(false);
  const { assistantOpen, assistantLoaded, toggleAssistant, onClose, toggleRef } =
    useAssistantDisclosure();
  // Start the shared presence read before contextual actions mount.
  useKeyPresent();
  const isData = route.name === 'data';
  const isViewer = state.access === 'viewer';
  return (
    <AssistantDisplayContext.Provider
      value={{ setupVisible: assistantOpen && setupVisible, setSetupVisible }}
    >
      <div
        className={
          assistantOpen
            ? `${FRAME_CLASSES} dock:grid-cols-[auto_minmax(0,1fr)_auto]`
            : FRAME_CLASSES
        }
      >
        <TopBar
          assistantOpen={assistantOpen}
          onToggleAssistant={toggleAssistant}
          assistantToggleRef={toggleRef}
        />
        <div className="min-w-0 col-span-full row-start-2">
          <ReadOnlyNotice />
          <EditorNotice />
        </div>
        <div className="contents" inert={isViewer}>
          <Canvas isHidden={isData} className={assistantOpen ? 'dock:col-start-2' : undefined} />
        </div>
        <StepBody isViewer={isViewer} assistantOpen={assistantOpen} />
        <AssistantDock open={assistantOpen} loaded={assistantLoaded} onClose={onClose} />
        <JsonDialog />
        <ImportDialog />
        <FixPreviewDialog />
      </div>
    </AssistantDisplayContext.Provider>
  );
}
