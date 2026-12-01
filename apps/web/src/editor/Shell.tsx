/** Places the canvas, step controls and optional assistant in the editor frame. */

import { type JSX, useState } from 'react';
import { LazySurface } from '../app/LazySurface';
import { DataStep, ImportDialog } from '../steps/data';
import { FixPreviewDialog, PublishStep } from '../steps/publish';
import { VisualizeStep } from '../steps/visualize';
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
    ? `${ASIDE_CLASSES} hidden min-[1440px]:block min-[1440px]:col-start-3 min-[1440px]:w-inspector`
    : ASIDE_CLASSES;
  if (route.name === 'data')
    return (
      <main
        className={
          assistantOpen
            ? `${DATA_CLASSES} col-span-1 min-[1440px]:col-start-2 min-[1440px]:col-span-2`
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
function AssistantDock({ open, onClose }: { open: boolean; onClose(): void }): JSX.Element {
  return (
    <div
      id="assistant"
      hidden={!open}
      className="min-h-0 min-w-0 col-start-2 row-start-3 overflow-auto border-l border-line-strong bg-canvas min-[1440px]:col-start-1 min-[1440px]:w-inspector min-[1440px]:border-l-0 min-[1440px]:border-r"
    >
      <LazySurface load={loadPanel} props={{ onClose }} />
    </div>
  );
}

function useAssistantDisclosure() {
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantLoaded, setAssistantLoaded] = useState(false);
  const toggleAssistant = () => {
    setAssistantLoaded(true);
    setAssistantOpen((open) => !open);
  };
  return {
    assistantOpen,
    assistantLoaded,
    toggleAssistant,
    onClose: () => setAssistantOpen(false),
  };
}

/** The editor frame: top bar, notice row, the canvas and the current step, and the dialogs. @throws Never. */
export function Shell(): JSX.Element {
  const { route, state } = useEditor();
  const { assistantOpen, assistantLoaded, toggleAssistant, onClose } = useAssistantDisclosure();
  const isData = route.name === 'data';
  const isViewer = state.access === 'viewer';
  return (
    <div
      className={
        assistantOpen
          ? `${FRAME_CLASSES} min-[1440px]:grid-cols-[auto_minmax(0,1fr)_auto]`
          : FRAME_CLASSES
      }
    >
      <TopBar assistantOpen={assistantOpen} onToggleAssistant={toggleAssistant} />
      <div className="min-w-0 col-span-full row-start-2">
        <ReadOnlyNotice />
        <EditorNotice />
      </div>
      <div
        className={assistantOpen ? 'contents min-[1440px]:[&>section]:col-start-2' : 'contents'}
        inert={isViewer}
      >
        <Canvas isHidden={isData} />
      </div>
      <StepBody isViewer={isViewer} assistantOpen={assistantOpen} />
      {assistantLoaded && <AssistantDock open={assistantOpen} onClose={onClose} />}
      <JsonDialog />
      <ImportDialog />
      <FixPreviewDialog />
    </div>
  );
}
