import type { JSX } from 'react';
import { Preview } from '../Preview';
import { ReaderPanel } from '../ReaderPanel';
import { classes } from '../ui';
import { CanvasToolbar } from './CanvasToolbar';
import { useEditor } from './EditorProvider';

/**
 * The canvas: its toolbar over a `panel` desk that holds the paper with the
 * chart, the editing hint and the observation details. It stays mounted in
 * every step; hidden, it keeps its column width but takes no height, no
 * pointer and no focus, so the chart keeps its element and geometry.
 * Preview and ReaderPanel are the prototype's components, so each sits in a
 * `data-legacy` wrapper.
 */

/** Props for {@link Canvas}. */
export interface CanvasProps {
  /** Hides the canvas without unmounting the chart, so its geometry and state survive. */
  isHidden: boolean;
}

/** In the large grid the canvas fills the first column of row 3, scrolling its desk. */
const CANVAS_CLASSES =
  'min-w-0 lg:col-start-1 lg:row-start-3 lg:grid lg:min-h-0 lg:grid-rows-[auto_minmax(0,1fr)]';
const HIDDEN_CLASSES = 'invisible pointer-events-none h-0 overflow-hidden';
const DESK_CLASSES = 'grid min-w-0 content-start gap-4 bg-panel p-4 lg:overflow-auto lg:p-6';
const PAPER_CLASSES = 'mx-auto w-full min-w-0 overflow-hidden border border-line bg-canvas';

const EDITING_HINT =
  'Double-click text to edit. Drag labels or annotations. Changes can be undone.';
const READING_HINT = 'Inspect values below, or edit text and annotations directly on the chart.';

/** The paper: the chart at the preview width, as the reader will see it. */
function Paper(): JSX.Element {
  const { state, dispatch, spec, previewSpec, previewRef, change } = useEditor();
  return (
    <section aria-label="Chart preview" className={PAPER_CLASSES} style={{ maxWidth: state.width }}>
      <div data-legacy>
        <Preview
          ref={previewRef}
          editing={state.editing && previewSpec === spec}
          onReview={(diagnostics) => dispatch({ type: 'diagnosticsChanged', diagnostics })}
          spec={previewSpec}
          editSource={spec}
          replay={state.replay}
          onChange={change}
          onInspect={(selection) => dispatch({ type: 'selectionChanged', selection })}
        />
      </div>
    </section>
  );
}

/** What the reader can do on the chart now: inspect values, or edit it directly. */
function EditHint(): JSX.Element {
  const { state } = useEditor();
  return (
    <p className="type-label m-0 mx-auto w-full max-w-192 text-ink-2">
      {state.editing ? EDITING_HINT : READING_HINT}
    </p>
  );
}

/** The desk with its toolbar, the paper holding the chart, and the observation details. */
export function Canvas({ isHidden }: CanvasProps): JSX.Element {
  const { state, spec, previewRef } = useEditor();
  const isChart = !('type' in spec);
  return (
    <section
      aria-label="Canvas"
      inert={isHidden}
      className={classes(CANVAS_CLASSES, isHidden && HIDDEN_CLASSES)}
    >
      <CanvasToolbar />
      <div className={DESK_CLASSES}>
        <Paper />
        {isChart && <EditHint />}
        <div data-legacy>
          <ReaderPanel
            selection={state.selection}
            spec={spec}
            onClose={() => previewRef.current?.clearSelection()}
          />
        </div>
      </div>
    </section>
  );
}
