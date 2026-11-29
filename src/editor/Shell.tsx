import { type JSX, useState } from 'react';
import { STEP_LABELS, TAB_LABELS } from '../app/routes';
import { DataStep, ImportDialog } from '../steps/data';
import { FixPreviewDialog, PublishStep } from '../steps/publish';
import { VisualizeStep } from '../steps/visualize';
import { classes } from '../ui';
import { Canvas } from './Canvas';
import { EditorNotice } from './EditorNotice';
import { useEditor } from './EditorProvider';
import { JsonDialog } from './JsonDialog';
import { PhoneSheet } from './PhoneSheet';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { TopBar } from './TopBar';

/**
 * The editor frame. From `lg` up it is a full-height grid: the top bar and the
 * notice row across, then the canvas beside a 320px aside. Below `lg` it is one
 * column that scrolls with the page: on Data a plain page, on Visualize and
 * Publish the canvas over the aside's bottom sheet ({@link PhoneSheet}), which
 * takes the rest of the window; the Shell holds whether that sheet is expanded,
 * so the state carries across steps. The canvas stays mounted in every step, in the
 * same column, so the chart keeps its element and its geometry; the Data step
 * lays its body over the hidden canvas across both columns. Each step has one
 * `main`: the canvas on Visualize and Publish, the Data body on Data.
 */

/** Row 3 of the large grid holds the canvas, the aside and the Data step. */
const FRAME_CLASSES =
  'min-h-screen bg-canvas type-body text-ink ' +
  'lg:grid lg:h-screen lg:grid-cols-desk lg:grid-rows-[auto_auto_minmax(0,1fr)]';
const DATA_FRAME_CLASSES = 'grid grid-cols-1 content-start';
/** A column, so the aside can take the height the canvas leaves and pin its sheet to the bottom. */
const DESK_FRAME_CLASSES = 'flex flex-col';
const DATA_CLASSES = 'min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-3 lg:overflow-auto';

/** The phone sheet's expanded state, owned above the steps so it outlives a trip through Data. */
interface SheetState {
  isExpanded: boolean;
  onExpandedChange: (isExpanded: boolean) => void;
}

/** The current step's body: the Data section, or the Visualize or Publish aside. */
function StepBody({ sheet, isViewer }: { sheet: SheetState; isViewer: boolean }): JSX.Element {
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
      <div className="contents" inert={isViewer}>
        <PhoneSheet label="Publish" place={STEP_LABELS.publish} {...sheet}>
          <PublishStep />
        </PhoneSheet>
      </div>
    );
  return (
    <div className="contents" inert={isViewer}>
      <PhoneSheet label="Inspector" place={TAB_LABELS[route.tab]} {...sheet}>
        <VisualizeStep
          tab={route.tab}
          onTabChange={(tab) => navigate({ name: 'visualize', tab })}
        />
      </PhoneSheet>
    </div>
  );
}

/** The editor frame: top bar, notice row, the canvas and the current step, and the dialogs. */
export function Shell(): JSX.Element {
  const { route, state } = useEditor();
  const isData = route.name === 'data';
  const isViewer = state.access === 'viewer';
  const [isSheetExpanded, setSheetExpanded] = useState(false);
  return (
    <div className={classes(FRAME_CLASSES, isData ? DATA_FRAME_CLASSES : DESK_FRAME_CLASSES)}>
      <TopBar />
      <div className="min-w-0 lg:col-span-2 lg:row-start-2">
        <ReadOnlyNotice />
        <EditorNotice />
      </div>
      <div className="contents" inert={isViewer}>
        <Canvas isHidden={isData} />
      </div>
      <StepBody
        sheet={{ isExpanded: isSheetExpanded, onExpandedChange: setSheetExpanded }}
        isViewer={isViewer}
      />
      <JsonDialog />
      <ImportDialog />
      <FixPreviewDialog />
    </div>
  );
}
