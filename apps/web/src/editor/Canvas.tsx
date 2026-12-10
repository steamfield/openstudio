/** The chart canvas, preview controls and observation details. */
import type { ReaderSelection } from '@opendata-ai/openchart-core';
import { needsGeography } from '@openstudio/core/geography/reference';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { darkModeOf } from '@openstudio/core/theme/dark-mode';
import { type JSX, type RefObject, useEffect, useRef, useState } from 'react';
import { classes } from '../ui';
import { CanvasToolbar } from './CanvasToolbar';
import { NoDataScreen } from './canvas/NoDataScreen';
import { ObservationDetails } from './canvas/ObservationDetails';
import { Preview } from './canvas/Preview';
import { RenderErrorNotice } from './canvas/RenderErrorNotice';
import { RepeatsBanner } from './canvas/RepeatsBanner';
import { ResizeHandles } from './canvas/ResizeHandles';
import { useCanvasEdit, useCanvasParts } from './canvas/useCanvasParts';
import { useRevealInView } from './canvas/useRevealInView';
import { useEditor } from './EditorProvider';
import { EMPTY_SELECTION } from './state/selection';
import { canvasInteraction } from './state/selectors';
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
  /** The shell grid's 1-based column for the desk, between the docked panels. */
  column: number;
}

/** The canvas sits in row 3, in the column the shell gives it. */
const CANVAS_CLASSES = 'min-w-0 row-start-3 grid min-h-0 grid-rows-[auto_minmax(0,1fr)]';
const HIDDEN_CLASSES = 'invisible pointer-events-none h-0 overflow-hidden';
/**
 * Rows keep their content height. The paper wrapper owns horizontal padding, so overflow
 * includes room beyond the right handle; notices stay in the desk-width grid track.
 */
const DESK_CLASSES =
  'grid grid-cols-[minmax(0,1fr)] min-w-0 auto-rows-max content-start gap-4 bg-panel overflow-auto py-6';
/** The hairline is a ring, which takes no layout width, so the chart gets the whole preview width. */
const PAPER_CLASSES =
  'relative mx-auto min-w-0 bg-canvas ring-1 ring-line focus-visible:focus-ring';
/** Without data the chart keeps its element but takes no room, no pointer and no focus. */
const NO_DATA_PREVIEW_CLASSES = 'invisible h-0 overflow-hidden';

/** What sits above the chart on the paper: the no-data screen or the render failure, if either. */
function PaperState(): JSX.Element | null {
  const { state, hasData } = useEditor();
  if (!hasData) return <NoDataScreen />;
  if (state.renderError !== null) return <RenderErrorNotice message={state.renderError} />;
  return null;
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
  onColumnSelect: (selection: TableColumnSelection | null, pointer?: boolean) => void;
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
  const onColumnSelect = (selection: TableColumnSelection | null, pointer?: boolean): void => {
    const changed =
      selection?.field !== selectedColumn?.field || selection?.index !== selectedColumn?.index;
    dispatch({
      type: 'tableColumnSelected',
      selection,
      field: pointer && changed ? 'Column heading' : undefined,
    });
    if (selection && route.name === 'visualize' && route.tab !== 'refine')
      navigate({ name: 'visualize', tab: 'refine' });
  };
  return { selectColumns, selectedColumn, onColumnSelect };
}

interface PaperProps {
  paperRef: RefObject<HTMLElement | null>;
  deskRef: RefObject<HTMLElement | null>;
  isHidden: boolean;
  onInspect: (selection: ReaderSelection) => void;
  draftHeight: number | undefined;
  onDraftHeight(height: number | undefined): void;
}

/** The paper: the chart at the preview width, as the reader will see it. */
function Paper({
  paperRef,
  deskRef,
  isHidden,
  onInspect,
  draftHeight,
  onDraftHeight,
}: PaperProps): JSX.Element {
  const {
    state,
    dispatch,
    spec: currentSpec,
    previewSpec: currentPreview,
    previewRef,
    hasData,
    route,
  } = useEditor();
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper || isHidden) return;
    let frame: number | null = null;
    let width = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width <= 0) return;
      width = Math.round(entry.contentRect.width);
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        dispatch({ type: 'previewWidthChanged', width });
      });
    });
    observer.observe(paper);
    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [paperRef, isHidden, dispatch]);
  const shownSpec = useShownValue(currentSpec, isHidden);
  const shownPreview = useShownValue(currentPreview, isHidden);
  const darkMode = useShownValue(darkModeOf(state.history.present), isHidden) ?? 'off';
  const spec = shownSpec ?? currentSpec;
  const previewSpec = shownPreview ?? currentPreview;
  const interaction =
    useShownValue(canvasInteraction(route, previewSpec, spec), isHidden) ?? 'read';
  useEffect(() => {
    // Data keeps the hidden renderer in its last mode, but must release its armed tool.
    if (route.name !== 'visualize' || route.tab !== 'annotate')
      previewRef.current?.setPlacementTool(null);
  }, [route, previewRef]);
  const edit = useCanvasEdit(spec);
  const parts = useCanvasParts(spec, previewSpec);
  const columnSelect = useColumnSelect(spec, isHidden);
  return (
    <section
      ref={paperRef}
      aria-label="Chart preview"
      tabIndex={-1}
      className={PAPER_CLASSES}
      style={{ width: state.width }}
    >
      <PaperState />
      <div inert={!hasData} className={hasData ? undefined : NO_DATA_PREVIEW_CLASSES}>
        {shownPreview && (
          <Preview
            ref={previewRef}
            interaction={interaction}
            onPlacementToolChange={(tool) => dispatch({ type: 'placementToolChanged', tool })}
            onReview={(diagnostics) => dispatch({ type: 'diagnosticsChanged', diagnostics })}
            spec={previewSpec}
            draftHeight={draftHeight}
            waitingFor={needsGeography(state.history.present)}
            darkMode={darkMode}
            editSource={spec}
            replay={state.replay}
            onEdit={edit}
            onInspect={onInspect}
            onError={(message) =>
              dispatch(message ? { type: 'renderFailed', message } : { type: 'renderRecovered' })
            }
            {...columnSelect}
            {...parts}
          />
        )}
      </div>
      {!isHidden && route.name === 'visualize' && (
        <ResizeHandles paperRef={paperRef} deskRef={deskRef} onDraftHeight={onDraftHeight} />
      )}
    </section>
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

/** The desk with its toolbar, the paper holding the chart, and the observation details. @throws Never. */
export function Canvas({ isHidden, column }: CanvasProps): JSX.Element {
  const { state, spec, previewSpec, route, previewRef } = useEditor();
  const canvasRef = useRef<HTMLElement>(null);
  const paperRef = useRef<HTMLElement>(null);
  const deskRef = useRef<HTMLElement>(null);
  const selection = useReaderSelection(state.selectionResets);
  const [draftHeight, setDraftHeight] = useState<number>();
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
      style={{ gridColumn: column }}
      className={classes(CANVAS_CLASSES, isHidden && HIDDEN_CLASSES)}
    >
      <CanvasToolbar draftHeight={draftHeight} />
      <section ref={deskRef} aria-label="Chart desk" className={DESK_CLASSES}>
        <div className="min-w-0 px-6 empty:hidden">
          <RepeatsBanner />
        </div>
        <div className="w-max min-w-full px-6">
          <Paper
            paperRef={paperRef}
            deskRef={deskRef}
            isHidden={isHidden}
            onInspect={selection.set}
            draftHeight={draftHeight}
            onDraftHeight={setDraftHeight}
          />
        </div>
        {canvasInteraction(route, previewSpec, spec) === 'read' && (
          <div className="min-w-0 px-6">
            <ObservationDetails
              selection={selection.current}
              spec={spec}
              onClose={closeObservationDetails}
            />
          </div>
        )}
      </section>
    </section>
  );
}
