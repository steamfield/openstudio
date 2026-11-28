import type { JSX } from 'react';
import { DataStep } from '../steps/data/DataStep';
import { ImportDialog } from '../steps/data/ImportDialog';
import { FixPreviewDialog } from '../steps/publish/FixPreviewDialog';
import { PublishStep } from '../steps/publish/PublishStep';
import { VisualizeStep } from '../steps/visualize/VisualizeStep';
import { Canvas } from './Canvas';
import { EditorNotice } from './EditorNotice';
import { useEditor } from './EditorProvider';
import { JsonDialog } from './JsonDialog';
import { TopBar } from './TopBar';

/**
 * The editor frame. From `lg` up it is a full-height grid: the top bar and the
 * notice row across, then the canvas beside a 320px aside. Below `lg` it is one
 * column that scrolls with the page. The canvas stays mounted in every step, in
 * the same column, so the chart keeps its element and its geometry; the Data
 * step lays its body over the hidden canvas across both columns. Each step has
 * one `main`: the canvas on Visualize and Publish, the Data body on Data.
 */

/** Row 3 of the large grid holds the canvas, the aside and the Data step. */
const FRAME_CLASSES =
  'grid min-h-screen grid-cols-1 content-start bg-canvas type-body text-ink ' +
  'lg:h-screen lg:grid-cols-[minmax(0,1fr)_var(--spacing-inspector)] lg:grid-rows-[auto_auto_minmax(0,1fr)]';
const ASIDE_CLASSES =
  'min-w-0 border-t border-line-strong lg:col-start-2 lg:row-start-3 lg:overflow-auto lg:border-t-0 lg:border-l';
const DATA_CLASSES = 'min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-3 lg:overflow-auto';

/** The current step's body: the Data section, or the Visualize or Publish aside. */
function StepBody(): JSX.Element {
  const { route, navigate } = useEditor();
  if (route.name === 'data')
    return (
      <main className={DATA_CLASSES}>
        <section aria-label="Data">
          <DataStep />
        </section>
      </main>
    );
  if (route.name === 'publish')
    return (
      <aside aria-label="Publish" className={ASIDE_CLASSES}>
        <PublishStep />
      </aside>
    );
  return (
    <aside aria-label="Inspector" className={ASIDE_CLASSES}>
      <VisualizeStep tab={route.tab} onTabChange={(tab) => navigate({ name: 'visualize', tab })} />
    </aside>
  );
}

/** The editor frame: top bar, notice row, the canvas and the current step, and the dialogs. */
export function Shell(): JSX.Element {
  const { route } = useEditor();
  return (
    <div data-ui className={FRAME_CLASSES}>
      <TopBar />
      <EditorNotice />
      <Canvas isHidden={route.name === 'data'} />
      <StepBody />
      <JsonDialog />
      <ImportDialog />
      <FixPreviewDialog />
    </div>
  );
}
