import type { JSX } from 'react';
import { DataStep, ImportDialog } from '../steps/data';
import { FixPreviewDialog, PublishStep } from '../steps/publish';
import { VisualizeStep } from '../steps/visualize';
import { Canvas } from './Canvas';
import { EditorNotice } from './EditorNotice';
import { useEditor } from './EditorProvider';
import { JsonDialog } from './JsonDialog';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { TopBar } from './TopBar';

/**
 * The editor frame is a full-height grid: the top bar and notice row across,
 * then the canvas beside a 320px aside. Below 1024px the window scrolls sideways.
 * The canvas stays mounted in every step, in the
 * same column, so the chart keeps its element and its geometry; the Data step
 * lays its body over the hidden canvas across both columns. Each step has one
 * `main`: the canvas on Visualize and Publish, the Data body on Data.
 */

/** Row 3 holds the canvas, the aside and the Data step. */
const FRAME_CLASSES =
  'min-h-screen min-w-desk bg-canvas type-body text-ink ' +
  'grid h-screen grid-cols-desk grid-rows-[auto_auto_minmax(0,1fr)]';
const DATA_CLASSES = 'min-w-0 col-span-2 col-start-1 row-start-3 overflow-auto';
const ASIDE_CLASSES = 'min-w-0 col-start-2 row-start-3 overflow-auto border-l border-line-strong';

/** The current step's body: the Data section, or the Visualize or Publish aside. */
function StepBody({ isViewer }: { isViewer: boolean }): JSX.Element {
  const { route, navigate } = useEditor();
  if (route.name === 'data')
    return (
      <main className={DATA_CLASSES}>
        <section aria-label="Data" inert={isViewer}>
          <DataStep />
        </section>
      </main>
    );
  if (route.name === 'publish')
    return (
      <aside aria-label="Publish" className={ASIDE_CLASSES} inert={isViewer}>
        <PublishStep />
      </aside>
    );
  return (
    <aside aria-label="Inspector" className={ASIDE_CLASSES} inert={isViewer}>
      <VisualizeStep tab={route.tab} onTabChange={(tab) => navigate({ name: 'visualize', tab })} />
    </aside>
  );
}

/** The editor frame: top bar, notice row, the canvas and the current step, and the dialogs. @throws Never. */
export function Shell(): JSX.Element {
  const { route, state } = useEditor();
  const isData = route.name === 'data';
  const isViewer = state.access === 'viewer';
  return (
    <div className={FRAME_CLASSES}>
      <TopBar />
      <div className="min-w-0 col-span-2 row-start-2">
        <ReadOnlyNotice />
        <EditorNotice />
      </div>
      <div className="contents" inert={isViewer}>
        <Canvas isHidden={isData} />
      </div>
      <StepBody isViewer={isViewer} />
      <JsonDialog />
      <ImportDialog />
      <FixPreviewDialog />
    </div>
  );
}
