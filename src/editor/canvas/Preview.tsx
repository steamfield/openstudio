/**
 * Draws chart, map and table previews, forwards chart edits to the editor, and in a table's select
 * mode forwards column header presses and draws the selected column.
 */
import type {
  ChartSpec,
  DataRow,
  DesignDiagnostic,
  EditTransaction,
  ElementRef,
  ReaderSelection,
  TableSpec,
} from '@opendata-ai/openchart-core';
import { diagnoseChart } from '@opendata-ai/openchart-engine';
import {
  type ChartInstance,
  createChart,
  createGeoMap,
  createReader,
  createTable,
  type GeoMapInstance,
  type ReaderController,
  type TableInstance,
  type TableUpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { elementFromEdit } from '../../core/edit';
import { messageOf } from '../../core/errors';
import type { SupportedSpec } from '../../core/spec-kind';
import { exportPreview } from './preview-export';
import { type PreviewColumnSelection, useTableColumnSelect } from './useTableColumnSelect';

/** The supported spec guard and type used by preview callers. */
export { isSupported, type SupportedSpec } from '../../core/spec-kind';
/** Controls for the rendered preview. */
export interface PreviewHandle {
  /**
   * Exports the current preview in the requested format.
   * @throws {Error} When the preview cannot render or export the requested format.
   */
  export(format: 'svg' | 'png' | 'csv'): string | Promise<Blob> | Promise<string>;
  /** Clears the reader's pinned observations. */
  clearSelection(): void;
}
interface PreviewProps {
  spec: SupportedSpec;
  /** Canonical document for reviewing a filtered preview. */
  editSource?: SupportedSpec;
  replay: number;
  editing?: boolean;
  onReview?: (diagnostics: DesignDiagnostic[]) => void;
  onEdit?: (target: ElementRef, transaction: EditTransaction) => void;
  onInspect: (state: ReaderSelection) => void;
  /**
   * Receives the engine's message whenever the chart cannot be drawn, and null
   * after each successful draw. When given, the preview shows no alert itself.
   */
  onError?: (message: string | null) => void;
  /** Mounts a table in select mode, where each header label is a button that selects its column. */
  selectColumns?: boolean;
  /** The table column drawn as selected; null or omitted selects none. */
  selectedColumn?: PreviewColumnSelection | null;
  /** Receives the column a header press selects, or null when the reader clears it with Escape. */
  onColumnSelect?: (selection: PreviewColumnSelection | null) => void;
}

function tableSortOf(spec: SupportedSpec): TableSpec['sort'] {
  return 'type' in spec && spec.type === 'table' ? spec.sort : undefined;
}

/** Updates the table, and resets its sort state when the default sort changed so a reader's header sort cannot hide it. */
function updateTable(
  table: TableInstance,
  spec: TableSpec,
  applied: { current: TableSpec['sort'] },
  options: TableUpdateOptions,
): void {
  table.update(spec, options);
  const previous = applied.current;
  if (spec.sort?.column !== previous?.column || spec.sort?.direction !== previous?.direction)
    table.setState({ sort: spec.sort ?? null });
  applied.current = spec.sort;
}

/** Renders the visualization and makes its export available through a ref. */
export const Preview = forwardRef<PreviewHandle, PreviewProps>(function Preview(
  {
    spec,
    editSource = spec,
    replay,
    editing = false,
    onReview,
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
  const latest = useRef({ spec, editSource, onEdit, onInspect, onReview, onError });
  latest.current = { spec, editSource, onEdit, onInspect, onReview, onError };
  const [error, setError] = useState('');
  useEffect(() => latest.current.onError?.(error || null), [error]);
  const kind = 'type' in spec ? spec.type : 'chart';
  const mountedSpec = useRef<SupportedSpec | null>(spec);
  const appliedSort = useRef(tableSortOf(spec));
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
  const review = useCallback(() => {
    const current = latest.current.editSource;
    if (!instance.current || !latest.current.onReview) return;
    if (!('type' in current))
      latest.current.onReview(diagnoseChart(current, (instance.current as ChartInstance).layout));
    else
      latest.current.onReview([
        {
          code: 'review.scope',
          severity: 'info',
          status: 'uncheckable',
          origin: 'default',
          path: '/',
          viewport: {
            width: Math.round(container.current?.clientWidth ?? 0),
            height: Math.round(container.current?.clientHeight ?? 0),
          },
          message:
            'Geometry review currently covers Cartesian charts. Check this map or table at each preview size and with keyboard input.',
        },
      ]);
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      export(format) {
        if (!instance.current || error)
          throw new Error(error || 'The visualization has not rendered yet.');
        return exportPreview(kind, instance.current, latest.current.spec, format);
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
    [kind, error],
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
            ...(editing ? { onEdit: edit } : {}),
          });
          instance.current = chart;
          if (!editing)
            reader.current = createReader(container.current, chart, current as ChartSpec, (state) =>
              latest.current.onInspect(state),
            );
        }
        mountedSpec.current = authored;
        appliedSort.current = tableSortOf(authored);
        setError('');
        review();
      } catch (reason) {
        setError(messageOf(reason));
      }
    };
    retryMount.current = mount;
    mount();
    // The renderer increments this generation after resize/font/layout work.
    // Review the actual layout; never substitute a requested preview width.
    const observer = new MutationObserver(review);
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
  }, [kind, replay, editing, review, selectsColumns]);
  useEffect(() => {
    if (spec === mountedSpec.current) return;
    if (!instance.current) {
      retryMount.current?.();
      return;
    }
    try {
      const current = structuredClone(spec);
      if ('type' in current && current.type === 'table')
        updateTable(
          instance.current as TableInstance,
          current,
          appliedSort,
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
      review();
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
  }, [spec, review, columnSelect]);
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
