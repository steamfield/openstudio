/**
 * Draws chart, map and table previews, forwards chart edits to the editor, and in a table's select
 * mode forwards column header presses and draws the selected column.
 */
import type { ChartSpec, DataRow, EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createChart,
  createGeoMap,
  createReader,
  createTable,
  type GeoMapInstance,
  type ReaderController,
  type TableInstance,
} from '@opendata-ai/openchart-vanilla';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { elementFromEdit } from '../../core/edit';
import { messageOf } from '../../core/errors';
import type { SupportedSpec } from '../../core/spec-kind';
import { designReview } from './design-review';
import type { PreviewHandle, PreviewProps } from './preview-contract';
import { exportPreview } from './preview-export';
import { useTableColumnSelect } from './useTableColumnSelect';
import { useTableDefaultSort } from './useTableDefaultSort';

/** The supported spec guard and type used by preview callers. */
export { isSupported, type SupportedSpec } from '../../core/spec-kind';
/** Imperative preview controls. @throws Through export when rendering fails. */
export type { PreviewHandle } from './preview-contract';

/** Renders the visualization and exposes export and selection. @throws Never; rendering failures reach onError. */
export const Preview = forwardRef<PreviewHandle, PreviewProps>(function Preview(
  {
    spec,
    editSource = spec,
    replay,
    editing = false,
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
  const instance = useRef<ChartInstance | TableInstance | GeoMapInstance | null>(null);
  const reader = useRef<ReaderController | null>(null);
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
  };
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const [error, setError] = useState('');
  useEffect(() => latest.current.onError?.(error || null), [error]);
  const kind = 'type' in spec ? spec.type : 'chart';
  const mountedSpec = useRef<SupportedSpec | null>(spec);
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
    if (!instance.current || !container.current) return;
    latest.current.onReview?.(
      designReview(latest.current.editSource, instance.current, container.current),
    );
    if (!('type' in latest.current.spec))
      latest.current.onDrawn?.((instance.current as ChartInstance).layout);
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      export(format) {
        if (!instance.current || error)
          throw new Error(error || 'The visualization has not rendered yet.');
        return exportPreview(kind, instance.current, format);
      },
      select(element) {
        if (!editing || kind !== 'chart' || !instance.current) return;
        const chart = instance.current as ChartInstance;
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
    }),
    [kind, error, editing],
  );
  // Select mode is a mount option, so turning it on or off also recreates the table.
  // biome-ignore lint/correctness/useExhaustiveDependencies: kind and replay intentionally recreate the imperative renderer.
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
        if ('type' in current && current.type === 'table')
          instance.current = createTable(container.current, current, {
            onRowClick: inspectRow,
            darkMode: 'off',
            ...columnSelect.mountOptions(),
          });
        else if ('type' in current && current.type === 'map')
          instance.current = createGeoMap(container.current, current, {
            onMarkClick: (event) => {
              if (event.data)
                inspectRow(event.name ? { Region: event.name, ...event.data } : event.data);
            },
            darkMode: 'off',
          });
        else {
          const chart = createChart(container.current, current as ChartSpec, {
            darkMode: 'off',
            interaction: editing ? 'edit' : 'read',
            ...(editing
              ? {
                  onEdit: edit,
                  onSelect: (element: ElementRef) => latest.current.onSelect?.(element),
                  onDeselect: (element: ElementRef) => latest.current.onDeselect?.(element),
                  selectedElement: latest.current.selectedElement ?? undefined,
                }
              : {}),
          });
          instance.current = chart;
          if (!editing)
            reader.current = createReader(container.current, chart, current as ChartSpec, (state) =>
              latest.current.onInspect(state),
            );
        }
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
      reader.current?.destroy();
      reader.current = null;
      instance.current?.destroy();
      instance.current = null;
    };
  }, [kind, replay, editing, drawn, selectsColumns, defaultSort]);
  useEffect(() => {
    if (spec === mountedSpec.current) return;
    if (!instance.current) {
      retryMount.current?.();
      return;
    }
    try {
      const current = structuredClone(spec);
      if ('type' in current && current.type === 'table')
        defaultSort.update(
          instance.current as TableInstance,
          current,
          columnSelect.updateOptions(),
        );
      else if ('type' in current && current.type === 'map')
        (instance.current as GeoMapInstance).update(current);
      else {
        (instance.current as ChartInstance).update(current as ChartSpec);
        reader.current?.update(current as ChartSpec);
      }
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
      reader.current?.destroy();
      reader.current = null;
      instance.current?.destroy();
      instance.current = null;
      mountedSpec.current = null;
      setError(messageOf(reason));
    }
  }, [spec, drawn, columnSelect, defaultSort]);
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
