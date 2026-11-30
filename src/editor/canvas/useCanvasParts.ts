/** Connects chart edits, selection and drawn notes to editor operations and state. */
import type { EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import { unplacedAnnotationIds } from '../../core/annotation-placement';
import { drawnTicksOf } from '../../core/axis-ticks';
import { type ChartRef, elementFromRef, formatRef, refFromElement } from '../../core/chart-ref';
import { ANNOTATION_APPEND_PATH } from '../../core/edit';
import { chartOf, type SupportedSpec } from '../../core/spec-kind';
import { useEditor } from '../EditorProvider';
import type { PreviewProps } from './preview-contract';
import { routeSelection } from './selection-route';

/** Applies canvas transactions and selects successfully appended notes. @throws Never. */
export function useCanvasEdit(
  spec: SupportedSpec,
): (element: ElementRef, transaction: EditTransaction) => void {
  const { apply, dispatch } = useEditor();
  return (element, transaction) => {
    const appending = element.type === 'annotation' && element.path === ANNOTATION_APPEND_PATH;
    const target: ChartRef | null = appending
      ? { kind: 'annotation', id: crypto.randomUUID() }
      : refFromElement(element, spec);
    if (!target) {
      dispatch({ type: 'noticeShown', message: 'This note has no unique id. Edit another note.' });
      return;
    }
    if (
      apply({ name: 'canvas.edit', input: { target: formatRef(target), transaction } }) &&
      appending
    )
      dispatch({ type: 'partSelected', part: target });
  };
}

/** Routes canvas selection and reports notes absent from the canonical layout. @throws Never. */
export function useCanvasParts(
  spec: SupportedSpec,
  previewSpec: SupportedSpec,
): Pick<PreviewProps, 'onSelect' | 'onDeselect' | 'onDrawn' | 'selectedElement'> & {
  clearPart(): void;
} {
  const { state, dispatch, route, navigate } = useEditor();
  const clearPart = useClearPart();
  return {
    clearPart,
    selectedElement: state.selectedPart ? elementFromRef(state.selectedPart, spec) : null,
    onSelect(element) {
      const selected = routeSelection(element, spec, route);
      if (!selected) return;
      dispatch({ type: 'partSelected', part: selected.part });
      if (selected.tab && (route.name !== 'visualize' || route.tab !== selected.tab))
        navigate({ name: 'visualize', tab: selected.tab });
    },
    onDeselect(element) {
      const part = refFromElement(element, spec);
      if (part) dispatch({ type: 'partDeselected', part });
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
