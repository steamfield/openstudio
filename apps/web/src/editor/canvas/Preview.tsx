/** React callbacks, selection and design review around the shared visualization mount. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import { elementFromEdit } from '@openstudio/core/edit';
import { chartOf } from '@openstudio/core/spec-kind';
import { type MountedVisualization, mountVisualization } from '@openstudio/mount';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { designReview } from './design-review';
import type { PreviewHandle, PreviewProps } from './preview-contract';
import { useControlledSelection } from './useControlledSelection';
import { useTableColumnSelect } from './useTableColumnSelect';

/** The supported spec guard and type used by preview callers. @throws Never. */
export { isSupported, type SupportedSpec } from '@openstudio/core/spec-kind';
/** Imperative preview controls. @throws Through export when rendering fails. */
export type { PreviewHandle } from './preview-contract';

/** Renders the visualization and exposes export and selection. @throws Never; rendering failures reach onError. */
export const Preview = forwardRef<PreviewHandle, PreviewProps>(function Preview(props, ref) {
  const {
    spec,
    replay,
    interaction = 'read',
    selectedElement,
    selectColumns = false,
    selectedColumn = null,
    onError,
  } = props;
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<MountedVisualization | null>(null);
  const mountedSpec = useRef(spec);
  const actualSelection = useRef<ElementRef | null>(selectedElement ?? null);
  const kind = 'type' in spec ? spec.type : 'chart';
  const mode = kind === 'table' ? (selectColumns ? 'select' : 'read') : interaction;
  const column = useTableColumnSelect(selectColumns && kind === 'table', selectedColumn);
  const synchronizeSelection = useControlledSelection(
    instance,
    actualSelection,
    interaction,
    selectedElement,
  );
  const latest = useRef({ ...props, mode, column, synchronizeSelection });
  latest.current = { ...props, mode, column, synchronizeSelection };
  const [error, setError] = useState('');
  useEffect(() => latest.current.onError?.(error || null), [error]);
  useImperativeHandle(
    ref,
    () => ({
      export(format) {
        if (!instance.current || error)
          throw new Error(error || 'The visualization has not rendered yet.');
        return instance.current.export({ format, scale: format === 'png' ? 2 : 1 });
      },
      select(element) {
        if (interaction !== 'read' && instance.current?.kind === 'chart')
          instance.current.select(element);
      },
      clearSelection() {
        instance.current?.clearReader();
      },
      setPlacementTool(tool) {
        instance.current?.setPlacementTool(tool);
      },
    }),
    [error, interaction],
  );
  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const current = latest.current;
    mountedSpec.current = current.spec;
    const mounted = mountVisualization(host, current.spec, {
      darkMode: 'off',
      reader: true,
      interaction: current.mode,
      selectionColor: getComputedStyle(host).getPropertyValue('--accent').trim() || undefined,
      selectedElement: kind === 'table' ? current.column : current.selectedElement,
      onEdit(transaction) {
        const drawn = chartOf(mountedSpec.current);
        const first = transaction.ops[0];
        if (!drawn || !first) return;
        const target = elementFromEdit(drawn, first);
        if (target) latest.current.onEdit?.(target, transaction);
      },
      onInspect: (selection) => latest.current.onInspect(selection),
      onSelect(element) {
        actualSelection.current = element;
        if (kind === 'table' && element.type === 'column')
          latest.current.onColumnSelect?.({ field: element.key, index: element.index });
        else latest.current.onSelect?.(element);
      },
      onDeselect(element) {
        actualSelection.current = null;
        if (kind === 'table') latest.current.onColumnSelect?.(null);
        else if (element) latest.current.onDeselect?.(element);
      },
      onPlacementToolChange: (tool) => latest.current.onPlacementToolChange?.(tool),
      onError: (message) => setError(message ?? ''),
      onDrawn({ layout }) {
        const current = latest.current;
        current.synchronizeSelection();
        const renderer = layout
          ? { kind: 'chart' as const, instance: { layout } }
          : kind === 'chart'
            ? null
            : { kind };
        if (renderer)
          current.onReview?.(designReview(current.editSource ?? current.spec, renderer, host));
        if (layout && chartOf(current.spec)) current.onDrawn?.(layout);
      },
    });
    instance.current = mounted;
    return () => {
      mounted.destroy();
      instance.current = null;
      actualSelection.current = null;
    };
  }, [kind]);
  const previous = useRef({ spec, column, kind });
  useEffect(() => {
    const before = previous.current;
    previous.current = { spec, column, kind };
    if (before.kind !== kind) return;
    if (before.spec !== spec) {
      instance.current?.update(spec, kind === 'table' ? { selectedElement: column } : undefined);
      mountedSpec.current = spec;
    } else if (before.column !== column) instance.current?.select(column);
  }, [spec, column, kind]);
  useEffect(() => instance.current?.setInteraction(mode), [mode]);
  const lastReplay = useRef(replay);
  useEffect(() => {
    if (lastReplay.current !== replay) instance.current?.replay();
    lastReplay.current = replay;
  }, [replay]);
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
