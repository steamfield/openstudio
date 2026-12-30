/** React callbacks, selection and design review around the shared visualization mount. */
import type { ElementRef, MarkEvent } from '@opendata-ai/openchart-core';
import { elementFromEdit } from '@openstudio/core/edit';
import { isUnattached } from '@openstudio/core/geography/predicates';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { chartOf, mapOf } from '@openstudio/core/spec-kind';
import { type MountedVisualization, mountVisualization } from '@openstudio/mount';
import {
  forwardRef,
  type JSX,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  boundaryNotice,
  onBoundaryNoticeChanged,
  requestBoundaryRetry,
} from '../../charts/geography';
import { Button, classes, Notice } from '../../ui';
import { designReview } from './design-review';
import type { PreviewHandle, PreviewProps } from './preview-contract';
import { useControlledSelection } from './useControlledSelection';
import { useTableColumnSelect } from './useTableColumnSelect';

// Both mounts must measure chart labels with the same fonts and CSS reset.
export const CHART_HOST_CLASSES = 'studio-chart font-chart';

/** The supported spec guard and type used by preview callers. @throws Never. */
export { isSupported, type SupportedSpec } from '@openstudio/core/spec-kind';
/** Imperative preview controls. @throws Never. */
export type { PreviewHandle } from './preview-contract';

/** In place of a bundled map whose boundaries did not load: which set, and Try again. */
function BoundariesNotice({ set }: { set: BundledGeographyId }): JSX.Element {
  const title = useSyncExternalStore(onBoundaryNoticeChanged, () => boundaryNotice(set));
  return (
    <div className="p-6">
      <Notice
        tone="warning"
        title={title}
        actions={<Button onPress={requestBoundaryRetry}>Try again</Button>}
      >
        <p>Your data and settings are kept, and edits still save. The map draws once they load.</p>
      </Notice>
    </div>
  );
}

/**
 * Renders the visualization and exposes selection. A bundled map whose boundaries are not attached
 * shows the boundaries notice for the set it waits for in its place, since the saved placeholder
 * would draw a triangle.
 * @throws Never; rendering failures reach onError.
 */
export const Preview = forwardRef<PreviewHandle, PreviewProps & { draftHeight?: number }>(
  function Preview(props, ref) {
    const spec = useMemo(
      () =>
        props.draftHeight === undefined || ('type' in props.spec && props.spec.type === 'table')
          ? props.spec
          : { ...props.spec, height: props.draftHeight },
      [props.spec, props.draftHeight],
    );
    const { waitingFor } = props;
    if (waitingFor !== undefined && isUnattached(mapOf(props.spec)?.geo.features))
      return <BoundariesNotice set={waitingFor} />;
    return <MountedPreview {...props} spec={spec} ref={ref} />;
  },
);

/** The mounted visualization behind {@link Preview}. */
const MountedPreview = forwardRef<PreviewHandle, PreviewProps>(function MountedPreview(props, ref) {
  const {
    spec,
    replay,
    darkMode,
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
  const pointerDown = useRef(false);
  const pointerClick = useRef<MouseEvent | null>(null);
  const synchronizing = useRef(false);
  const kind = 'type' in spec ? spec.type : 'chart';
  const mode = kind === 'table' ? (selectColumns ? 'select' : 'read') : interaction;
  const column = useTableColumnSelect(selectColumns && kind === 'table', selectedColumn);
  const synchronizeSelection = useControlledSelection(
    instance,
    actualSelection,
    interaction,
    selectedElement,
    synchronizing,
  );
  const latest = useRef({ ...props, mode, column, synchronizeSelection });
  latest.current = { ...props, mode, column, synchronizeSelection };
  const [error, setError] = useState('');
  useEffect(() => latest.current.onError?.(error || null), [error]);
  useImperativeHandle(
    ref,
    () => ({
      get layout() {
        return instance.current?.layout ?? null;
      },
      select(element) {
        if (interaction !== 'read' && instance.current?.kind === 'chart')
          instance.current.select(element, { focus: false });
      },
      focus() {
        container.current?.querySelector<SVGSVGElement>('svg')?.focus({ preventScroll: true });
      },
      clearSelection() {
        instance.current?.clearReader();
      },
      setPlacementTool(tool) {
        instance.current?.setPlacementTool(tool);
      },
    }),
    [interaction],
  );
  useEffect(() => {
    const host = container.current;
    if (!host) return;
    // The engine selects in its SVG's click capture handler, then focuses the SVG.
    // Limit the pointer signal to that click; placement, keyboard and API selections are later.
    const down = (event: PointerEvent) => {
      pointerDown.current = event.button === 0;
    };
    const click = (event: MouseEvent) => {
      // OpenChart redispatches a click from the hit area to its line or labelled bar.
      if (pointerClick.current && pointerClick.current.eventPhase !== Event.NONE) return;
      pointerClick.current = pointerDown.current && event.detail === 1 ? event : null;
      pointerDown.current = false;
    };
    const clearPointer = () => {
      pointerDown.current = false;
      pointerClick.current = null;
    };
    // Tab previews a part in the chart. Only activation should open its inspector.
    let navigation: KeyboardEvent | undefined;
    const keydown = (event: KeyboardEvent) => {
      clearPointer();
      if (kind !== 'chart' || latest.current.mode === 'read') return;
      if (event.key === 'Tab') {
        if (event.target instanceof SVGSVGElement) navigation = event;
      } else if (
        event.target instanceof SVGSVGElement &&
        actualSelection.current &&
        (event.key === 'Enter' || event.key === ' ')
      ) {
        if (event.key === ' ') event.preventDefault();
        latest.current.onSelect?.(actualSelection.current, false);
      }
    };
    host.addEventListener('pointerdown', down, true);
    host.addEventListener('click', click, true);
    host.addEventListener('pointercancel', clearPointer, true);
    host.addEventListener('keydown', keydown, true);
    const current = latest.current;
    mountedSpec.current = current.spec;
    const mounted = mountVisualization(host, current.spec, {
      darkMode: current.darkMode,
      reader: true,
      interaction: current.mode,
      selectBarMarks: true,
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
        const pointer =
          pointerClick.current !== null && pointerClick.current.eventPhase !== Event.NONE;
        pointerClick.current = null;
        actualSelection.current = element;
        // Redrawing the editor's own selection is no new choice, so it opens no inspector.
        if (synchronizing.current) return;
        if (kind === 'table' && element.type === 'column')
          latest.current.onColumnSelect?.({ field: element.key, index: element.index }, pointer);
        else if (!navigation || navigation.eventPhase === Event.NONE)
          latest.current.onSelect?.(element, pointer);
      },
      onDeselect(element) {
        actualSelection.current = null;
        if (kind === 'table') latest.current.onColumnSelect?.(null);
        else {
          // OpenChart deselects before every replacing selection, so a mark ends with its selection.
          latest.current.onMarkSelect?.(null);
          if (element) latest.current.onDeselect?.(element);
        }
      },
      ...(current.onMarkSelect
        ? {
            onMarkClick({ datum }: MarkEvent) {
              if (latest.current.mode !== 'read') latest.current.onMarkSelect?.(datum);
            },
          }
        : {}),
      onPlacementToolChange: (tool) => latest.current.onPlacementToolChange?.(tool),
      onError: (message) => {
        if (message) console.error('The preview could not be drawn.', message);
        setError(message ? 'The chart could not be drawn' : '');
      },
      onDrawn({ layout }) {
        const current = latest.current;
        current.onReady?.();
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
      host.removeEventListener('pointerdown', down, true);
      host.removeEventListener('click', click, true);
      host.removeEventListener('pointercancel', clearPointer, true);
      host.removeEventListener('keydown', keydown, true);
      clearPointer();
      mounted.destroy();
      instance.current = null;
      actualSelection.current = null;
    };
  }, [kind]);
  useEffect(() => instance.current?.setDarkMode(darkMode), [darkMode]);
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
        className={classes(
          CHART_HOST_CLASSES,
          'w-full min-w-0 min-h-0',
          !('height' in spec && spec.height !== undefined) && 'data-[kind=map]:h-map',
        )}
        data-kind={kind}
        ref={container}
      />
    </>
  );
});
