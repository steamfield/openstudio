/** The chart canvas, preview controls and observation details. */
import type { EditTransaction, ElementRef, ReaderSelection } from '@opendata-ai/openchart-core';
import { type JSX, type RefObject, useRef, useState } from 'react';
import { type ChartRef, formatRef, refFromElement } from '../core/chart-ref';
import { ANNOTATION_APPEND_PATH } from '../core/edit';
import { type SupportedSpec, tableOf } from '../core/spec-kind';
import { classes } from '../ui';
import { CanvasToolbar } from './CanvasToolbar';
import { NoDataScreen } from './canvas/NoDataScreen';
import { ObservationDetails } from './canvas/ObservationDetails';
import { Preview } from './canvas/Preview';
import { RenderErrorNotice } from './canvas/RenderErrorNotice';
import { RepeatsBanner } from './canvas/RepeatsBanner';
import { useRevealInView } from './canvas/useRevealInView';
import { useEditor } from './EditorProvider';
import { EMPTY_SELECTION } from './state/selection';
import type { TableColumnSelection } from './state/state';
import { selectedColumnIndex } from './state/table-column-selection';

/**
 * The canvas: its toolbar over a `panel` desk that holds the paper with the
 * chart, the editing hint and the observation details. Shown, it is the page's
 * `main` landmark. It stays mounted in every step; hidden, it keeps its column
 * width but takes no height, no pointer and no focus, and gives up the `main`
 * role, so the chart keeps its element and geometry. Revealed by a step change,
 * it scrolls back into view if the page was left scrolled past it.
 * While hidden the chart does no work: a chart opened on the Data step mounts
 * its Preview only when the canvas is first shown, and a shown chart keeps the
 * spec it last drew until the canvas is shown again, so editing or scrolling
 * the Data grid never waits on the chart. Once mounted, the Preview is never
 * unmounted: with no data it is hidden under the no-data screen, and when it
 * cannot draw, the render-error notice sits above it.
 * Closing the observation details clears the pins and moves focus to the paper,
 * since the Close button that held it unmounts.
 * On the Visualize step a table's header labels select their column: the press opens that
 * column's settings on the Refine tab, and the list's selection marks the header in turn.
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
/** Below `sm` the desk's side margin is 8px, so a phone gives the chart its width. */
const DESK_CLASSES =
  'grid min-w-0 content-start gap-4 bg-panel px-2 py-4 sm:px-4 lg:overflow-auto lg:p-6';
/** The hairline is a ring, which takes no layout width, so the chart gets the whole preview width. */
const PAPER_CLASSES =
  'mx-auto w-full min-w-0 overflow-hidden bg-canvas ring-1 ring-line focus-visible:focus-ring';
/** Without data the chart keeps its element but takes no room, no pointer and no focus. */
const NO_DATA_PREVIEW_CLASSES = 'invisible h-0 overflow-hidden';

const EDITING_HINT =
  'Double-click text to edit. Drag labels or annotations. Changes can be undone.';
const READING_HINT = 'Inspect values below, or edit text and annotations directly on the chart.';

/** What sits above the chart on the paper: the no-data screen or the render failure, if either. */
function PaperState(): JSX.Element | null {
  const { state, hasData } = useEditor();
  if (!hasData) return <NoDataScreen />;
  if (state.renderError !== null) return <RenderErrorNotice message={state.renderError} />;
  return null;
}

function useCanvasEdit(
  spec: SupportedSpec,
): (element: ElementRef, transaction: EditTransaction) => void {
  const { apply, dispatch } = useEditor();
  return (element, transaction) => {
    const target: ChartRef | null =
      element.type === 'annotation' && element.path === ANNOTATION_APPEND_PATH
        ? { kind: 'annotation', id: crypto.randomUUID() }
        : refFromElement(element, spec);
    if (!target) {
      dispatch({ type: 'noticeShown', message: 'This note has no unique id. Edit another note.' });
      return;
    }
    apply({ name: 'canvas.edit', input: { target: formatRef(target), transaction } });
  };
}

/**
 * `value` while the canvas is shown; while it is hidden, the value it had when last shown, or
 * undefined when it has not been shown yet.
 */
function useShownValue<T>(value: T, isHidden: boolean): T | undefined {
  const [shown, setShown] = useState<{ value: T } | undefined>(isHidden ? undefined : { value });
  if (!isHidden && shown?.value !== value) setShown({ value });
  return isHidden ? shown?.value : value;
}

/** What the Preview needs to select table columns from their headers. */
interface ColumnSelect {
  selectColumns: boolean;
  selectedColumn: TableColumnSelection | null;
  onColumnSelect: (selection: TableColumnSelection | null) => void;
}

/**
 * Column selection for the drawn `spec`: on while the canvas was last shown on Visualize, the
 * open column resolved in `spec`, and a press that opens it on the Refine tab.
 */
function useColumnSelect(spec: SupportedSpec, isHidden: boolean): ColumnSelect {
  const { state, dispatch, route, navigate } = useEditor();
  const selectColumns = useShownValue(route.name === 'visualize', isHidden) ?? false;
  const table = tableOf(spec);
  const index = table ? selectedColumnIndex(table, state.tableColumn) : null;
  const selectedColumn =
    index === null || !state.tableColumn ? null : { field: state.tableColumn.field, index };
  const onColumnSelect = (selection: TableColumnSelection | null): void => {
    dispatch({ type: 'tableColumnSelected', selection });
    if (selection && route.name === 'visualize' && route.tab !== 'refine')
      navigate({ name: 'visualize', tab: 'refine' });
  };
  return { selectColumns, selectedColumn, onColumnSelect };
}

interface PaperProps {
  paperRef: RefObject<HTMLElement | null>;
  isHidden: boolean;
  onInspect: (selection: ReaderSelection) => void;
}

/** The paper: the chart at the preview width, as the reader will see it. */
function Paper({ paperRef, isHidden, onInspect }: PaperProps): JSX.Element {
  const {
    state,
    dispatch,
    spec: currentSpec,
    previewSpec: currentPreview,
    previewRef,
    hasData,
  } = useEditor();
  const shownSpec = useShownValue(currentSpec, isHidden);
  const shownPreview = useShownValue(currentPreview, isHidden);
  const spec = shownSpec ?? currentSpec;
  const previewSpec = shownPreview ?? currentPreview;
  const editing = state.editing && previewSpec === spec;
  const edit = useCanvasEdit(spec);
  const columnSelect = useColumnSelect(spec, isHidden);
  return (
    <section
      ref={paperRef}
      aria-label="Chart preview"
      tabIndex={-1}
      className={PAPER_CLASSES}
      style={{ maxWidth: state.width }}
    >
      <PaperState />
      <div inert={!hasData} className={hasData ? undefined : NO_DATA_PREVIEW_CLASSES}>
        {shownPreview && (
          <Preview
            ref={previewRef}
            editing={editing}
            onReview={(diagnostics) => dispatch({ type: 'diagnosticsChanged', diagnostics })}
            spec={previewSpec}
            editSource={spec}
            replay={state.replay}
            onEdit={edit}
            onInspect={onInspect}
            onError={(message) =>
              dispatch(message ? { type: 'renderFailed', message } : { type: 'renderRecovered' })
            }
            {...columnSelect}
          />
        )}
      </div>
    </section>
  );
}

/** What the reader can do on the chart now: inspect values, or edit it directly. */
function EditHint(): JSX.Element {
  const { state } = useEditor();
  return (
    <p className="type-label mx-auto w-full max-w-192 text-ink-2">
      {state.editing ? EDITING_HINT : READING_HINT}
    </p>
  );
}

/**
 * The reader's previewed or pinned observation. It lives here rather than in the editor state, so
 * a hover re-renders the canvas alone. It clears whenever `resets` changes.
 */
function useReaderSelection(resets: number): {
  current: ReaderSelection;
  set: (selection: ReaderSelection) => void;
} {
  const [held, setHeld] = useState({ resets, selection: EMPTY_SELECTION });
  const current = held.resets === resets ? held.selection : EMPTY_SELECTION;
  return { current, set: (selection) => setHeld({ resets, selection }) };
}

/** The desk with its toolbar, the paper holding the chart, and the observation details. */
export function Canvas({ isHidden }: CanvasProps): JSX.Element {
  const { state, spec, isChart, hasData, previewRef } = useEditor();
  const canvasRef = useRef<HTMLElement>(null);
  const paperRef = useRef<HTMLElement>(null);
  const selection = useReaderSelection(state.selectionResets);
  useRevealInView(canvasRef, isHidden);
  const closeObservationDetails = (): void => {
    previewRef.current?.clearSelection();
    paperRef.current?.focus();
  };
  return (
    // The role changes instead of the element, which would remount the chart.
    <section
      ref={canvasRef}
      aria-label="Canvas"
      role={isHidden ? undefined : 'main'}
      inert={isHidden}
      className={classes(CANVAS_CLASSES, isHidden && HIDDEN_CLASSES)}
    >
      <CanvasToolbar />
      <div className={DESK_CLASSES}>
        <RepeatsBanner />
        <Paper paperRef={paperRef} isHidden={isHidden} onInspect={selection.set} />
        {isChart && hasData && <EditHint />}
        <ObservationDetails
          selection={selection.current}
          spec={spec}
          onClose={closeObservationDetails}
        />
      </div>
    </section>
  );
}
