/** Draws chart, map and table previews and forwards chart edits to the editor. */
import type {
  ChartSpec,
  DataRow,
  DesignDiagnostic,
  EditTransaction,
  ElementRef,
  ReaderSelection,
} from '@opendata-ai/openchart-core';
import { diagnoseChart } from '@opendata-ai/openchart-engine';
import {
  type ChartInstance,
  createChart,
  createGeoMap,
  createReader,
  createTable,
  exportCSV,
  type GeoMapInstance,
  type ReaderController,
  type TableInstance,
} from '@opendata-ai/openchart-vanilla';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { elementFromEdit } from '../../core/edit';
import type { SupportedSpec } from '../../core/spec-kind';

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
}

/** Renders the visualization and makes its export available through a ref. */
export const Preview = forwardRef<PreviewHandle, PreviewProps>(function Preview(
  { spec, editSource = spec, replay, editing = false, onReview, onEdit, onInspect, onError },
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
  const retryMount = useRef<(() => void) | null>(null);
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
        if (kind === 'table' && format !== 'csv') throw new Error('Tables support CSV export.');
        if (format === 'csv') return exportCSV(latest.current.spec.data);
        if (kind === 'map') return (instance.current as GeoMapInstance).export(format);
        if (format === 'svg') return (instance.current as ChartInstance).export('svg');
        return (instance.current as ChartInstance).export('png');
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
        setError('');
        review();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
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
  }, [kind, replay, editing, review]);
  useEffect(() => {
    if (spec === mountedSpec.current) return;
    if (!instance.current) {
      retryMount.current?.();
      return;
    }
    try {
      const current = structuredClone(spec);
      if ('type' in current && current.type === 'table')
        (instance.current as TableInstance).update(current);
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
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [spec, review]);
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
