/**
 * Draws chart, map and table previews, forwards chart edits to the editor, and in a table's select
 * mode forwards column header presses and draws the selected column.
 */
import type { DataRow, EditTransaction } from '@opendata-ai/openchart-core';
import { elementFromEdit } from '@openstudio/core/edit';
import { messageOf } from '@openstudio/core/errors';
import { chartOf, mapOf, type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { designReview } from './design-review';
import { mountRenderer, type PreviewRenderer } from './mountRenderer';
import type { PreviewHandle, PreviewProps } from './preview-contract';
import { exportPreview } from './preview-export';
import { useChartInteraction } from './useChartInteraction';
import { useControlledSelection } from './useControlledSelection';
import { useReplay } from './useReplay';
import { useTableColumnSelect } from './useTableColumnSelect';
import { useTableDefaultSort } from './useTableDefaultSort';

/** The supported spec guard and type used by preview callers. @throws Never. */
export { isSupported, type SupportedSpec } from '@openstudio/core/spec-kind';
/** Imperative preview controls. @throws Through export when rendering fails. */
export type { PreviewHandle } from './preview-contract';

/** Renders the visualization and exposes export and selection. @throws Never; rendering failures reach onError. */
export const Preview = forwardRef<PreviewHandle, PreviewProps>(function Preview(
  {
    spec,
    editSource = spec,
    replay,
    interaction = 'read',
    onPlacementToolChange,
    onReview,
    onSelect,
    onDeselect,
    onDrawn,
    selectedElement,
    onEdit,
    onInspect,
    onError,
    selectColumns = false,
    selectedColumn = null,
    onColumnSelect,
  },
  ref,
) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<PreviewRenderer | null>(null);
  const callbacks = {
    spec,
    editSource,
    onEdit,
    onInspect,
    onReview,
    onError,
    onSelect,
    onDeselect,
    onDrawn,
    selectedElement,
    interaction,
    onPlacementToolChange,
  };
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const [error, setError] = useState('');
  useEffect(() => latest.current.onError?.(error || null), [error]);
  const kind = 'type' in spec ? spec.type : 'chart';
  const mountReplay = kind === 'chart' ? 0 : replay;
  const mountedSpec = useRef<SupportedSpec | null>(spec);
  const { reader, startReader, stopReader } = useChartInteraction({
    interaction,
    instance,
    container,
    mountedSpec,
    onInspect,
    onFailure: setError,
  });
  const defaultSort = useTableDefaultSort(spec);
  const retryMount = useRef<(() => void) | null>(null);
  // Only a table has columns to select, so a chart or map never remounts when this changes.
  const selectsColumns = selectColumns && kind === 'table';
  const columnSelect = useTableColumnSelect({
    instance,
    drawnSpec: mountedSpec,
    spec,
    enabled: selectsColumns,
    selected: selectedColumn,
    onSelect: onColumnSelect,
    onFailure: setError,
  });
  const drawn = useCallback(() => {
    if (!instance.current || !container.current || mountedSpec.current !== latest.current.spec)
      return;
    latest.current.onReview?.(
      designReview(latest.current.editSource, instance.current, container.current),
    );
    if (instance.current.kind === 'chart' && chartOf(latest.current.spec))
      latest.current.onDrawn?.(instance.current.instance.layout);
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      export(format) {
        if (!instance.current || error)
          throw new Error(error || 'The visualization has not rendered yet.');
        return exportPreview(instance.current, format);
      },
      select(element) {
        if (interaction === 'read' || instance.current?.kind !== 'chart') return;
        const chart = instance.current.instance;
        if (element) chart.select(element);
        else chart.deselect();
      },
      clearSelection() {
        reader.current?.clear();
        latest.current.onInspect({
          preview: null,
          pinned: [],
          announcement: 'Selection dismissed.',
        });
      },
      setPlacementTool(tool) {
        const chart = instance.current;
        if (chart?.kind === 'chart') chart.instance.setPlacementTool(tool);
      },
    }),
    [error, interaction, reader],
  );
  // Table column selection is a mount option, so toggling it recreates only the table.
  // biome-ignore lint/correctness/useExhaustiveDependencies: kind and mountReplay intentionally recreate the imperative renderer.
  useEffect(() => {
    if (!container.current) return;
    const mount = () => {
      if (!container.current) return;
      const authored = latest.current.spec;
      latest.current.onInspect({ preview: null, pinned: [], announcement: '' });
      const inspectRow = (datum: DataRow) =>
        latest.current.onInspect({
          preview: null,
          pinned: [
            { observation: JSON.stringify(datum), persistent: false, datum, state: 'visible' },
          ],
          announcement: 'Observation pinned.',
        });
      const edit = (transaction: EditTransaction) => {
        const drawn = mountedSpec.current;
        const first = transaction.ops[0];
        if (!drawn || 'type' in drawn || !first) return;
        // The renderer's callback carries source paths and no element reference.
        const target = elementFromEdit(drawn, first);
        if (target) latest.current.onEdit?.(target, transaction);
      };
      try {
        // OpenChart can write scale defaults into the encoding it receives.
        const current = structuredClone(authored);
        const renderer = mountRenderer(
          container.current,
          current,
          latest,
          inspectRow,
          edit,
          columnSelect.mountOptions(),
          setError,
        );
        instance.current = renderer;
        const chart = chartOf(current);
        if (renderer.kind === 'chart' && chart && latest.current.interaction === 'read')
          startReader(renderer.instance, chart);
        mountedSpec.current = authored;
        defaultSort.mounted(authored);
        setError('');
        drawn();
      } catch (reason) {
        setError(messageOf(reason));
      }
    };
    retryMount.current = mount;
    mount();
    // The renderer increments this generation after resize/font/layout work.
    // Review the actual layout; never substitute a requested preview width.
    const observer = new MutationObserver(drawn);
    observer.observe(container.current, {
      attributes: true,
      attributeFilter: ['data-oc-render-gen'],
    });
    return () => {
      observer.disconnect();
      retryMount.current = null;
      stopReader();
      instance.current?.instance.destroy();
      instance.current = null;
    };
  }, [kind, mountReplay, drawn, selectsColumns, defaultSort, startReader, stopReader]);
  useEffect(() => {
    if (spec === mountedSpec.current) return;
    if (!instance.current) {
      retryMount.current?.();
      return;
    }
    try {
      const current = structuredClone(spec);
      const renderer = instance.current;
      const table = tableOf(current);
      const map = mapOf(current);
      const chart = chartOf(current);
      if (renderer.kind === 'table' && table)
        defaultSort.update(renderer.instance, table, columnSelect.updateOptions());
      else if (renderer.kind === 'map' && map) renderer.instance.update(map);
      else if (renderer.kind === 'chart' && chart) {
        renderer.instance.update(chart);
        reader.current?.update(chart);
      } else return;
      if ('type' in spec)
        latest.current.onInspect({
          preview: null,
          pinned: [],
          announcement:
            'The visualization changed. Select an observation to inspect its current values.',
        });
      mountedSpec.current = spec;
      setError('');
      drawn();
    } catch (reason) {
      // A failed update can leave the renderer half drawn. Drop it, so the next spec, even the
      // one Undo returns, mounts a fresh renderer and clears this error.
      stopReader();
      instance.current?.instance.destroy();
      instance.current = null;
      mountedSpec.current = null;
      setError(messageOf(reason));
    }
  }, [spec, drawn, columnSelect, defaultSort, reader, stopReader]);
  useReplay(replay, instance, drawn, setError);
  useControlledSelection(instance, interaction, selectedElement, setError);
  return (
    <>
      {error && !onError && (
        <p role="alert" className="type-body text-danger">
          {error}
        </p>
      )}
      <div
        className="studio-chart w-full min-w-0 min-h-0 font-chart data-[kind=map]:h-map"
        data-kind={kind}
        ref={container}
      />
    </>
  );
});
