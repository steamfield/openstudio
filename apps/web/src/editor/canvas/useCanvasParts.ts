/** Connects chart edits, selection and drawn notes to editor operations and state. */
import type { EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import { unplacedAnnotationIds } from '@openstudio/core/annotation-placement';
import { drawnTicksOf } from '@openstudio/core/axis-ticks';
import { canvasEditCall } from '@openstudio/core/canvas-edit';
import { elementFromRef } from '@openstudio/core/chart-ref';
import { ANNOTATION_APPEND_PATH } from '@openstudio/core/edit';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import { useEditor } from '../EditorProvider';
import { markFromDatum } from '../state/selected-mark';
import { samePart } from '../state/selection';
import type { PreviewProps } from './preview-contract';
import { inspectorPart, routeSelection } from './selection-route';

/** Applies canvas transactions and selects successfully appended notes. @throws Never. */
export function useCanvasEdit(
  spec: SupportedSpec,
): (element: ElementRef, transaction: EditTransaction) => void {
  const { apply, dispatch } = useEditor();
  return (element, transaction) => {
    const edit = canvasEditCall(spec, element, transaction, () => crypto.randomUUID());
    if (!edit) {
      dispatch({
        type: 'noticeShown',
        message: 'This note has no unique id. Edit another note.',
        tone: 'info',
      });
      return;
    }
    if (apply(edit.call) && edit.appended && element.path === ANNOTATION_APPEND_PATH)
      dispatch({ type: 'partSelected', part: edit.target });
  };
}

/** Routes canvas selection and reports notes absent from the canonical layout. @throws Never. */
export function useCanvasParts(
  spec: SupportedSpec,
  previewSpec: SupportedSpec,
): Pick<PreviewProps, 'onSelect' | 'onDeselect' | 'onMarkSelect' | 'onDrawn' | 'selectedElement'> {
  const { state, dispatch, route, navigate } = useEditor();
  return {
    selectedElement: state.selectedPart ? elementFromRef(state.selectedPart, spec) : null,
    onSelect(element, pointer) {
      const part = inspectorPart(element, spec);
      const selected = routeSelection(
        element,
        spec,
        route,
        pointer && !samePart(state.selectedPart, part),
        state.placementTool !== null,
      );
      if (!selected) return;
      dispatch({ type: 'partSelected', part: selected.part, field: selected.field });
      if (selected.tab && (route.name !== 'visualize' || route.tab !== selected.tab))
        navigate({ name: 'visualize', tab: selected.tab });
    },
    onDeselect(element) {
      const part = inspectorPart(element, spec);
      if (part) dispatch({ type: 'partDeselected', part });
    },
    // A clicked bar or column keeps its series selected and offers its own actions on Refine.
    onMarkSelect(datum) {
      const mark = datum ? markFromDatum(spec, datum) : null;
      dispatch({ type: 'markSelected', mark });
      if (mark && route.name === 'visualize' && route.tab !== 'refine')
        navigate({ name: 'visualize', tab: 'refine' });
    },
    onDrawn(layout) {
      if (previewSpec === spec) dispatch({ type: 'ticksReported', ticks: drawnTicksOf(layout) });
      const chart = chartOf(spec);
      const ids = previewSpec === spec && chart ? unplacedAnnotationIds(chart, layout) : [];
      dispatch({ type: 'placementReported', ids });
    },
  };
}

/** Clears the selected chart part in both the preview and editor state. @throws Never. */
export function useClearPart(): () => void {
  const { state, dispatch, previewRef } = useEditor();
  return () => {
    previewRef.current?.select(null);
    if (state.selectedPart) dispatch({ type: 'partDeselected', part: state.selectedPart });
  };
}
