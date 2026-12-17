/** A move-only hit target over a label drawn by OpenChart. */
import type { ChartSpec, Rect } from '@opendata-ai/openchart-core';
import { canvasEditCall } from '@openstudio/core/canvas-edit';
import { textNoteOf } from '@openstudio/core/social-layout';
import type { MountedVisualization } from '@openstudio/mount';
import { type PointerEvent, useRef } from 'react';
import { useEditor } from '../EditorProvider';
import { useSocial } from '../SocialProvider';

interface Offset {
  dx: number;
  dy: number;
}
interface Gesture {
  pointerId: number;
  x: number;
  y: number;
  original: Rect;
  mount?: MountedVisualization;
  scale?: number;
  origin?: Rect;
}

function located(chart: ChartSpec, id: string, offset: Offset): ChartSpec {
  return {
    ...chart,
    annotations: chart.annotations?.map((note) =>
      note.id === id && note.type === 'text' ? { ...note, offset } : note,
    ),
  };
}

function bounds(mount: MountedVisualization, id: string) {
  return mount.layout?.annotations.find((note) => note.id === id && note.type === 'text')?.bounds;
}

/** Measures the origin on the same engine mount because automatic placement can change alignment. */
function displace(
  mount: MountedVisualization,
  chart: ChartSpec,
  id: string,
  start: Gesture,
  x: number,
  y: number,
) {
  if (!start.origin) {
    mount.update(located(chart, id, { dx: 0, dy: 0 }));
    start.origin = bounds(mount, id);
  }
  if (!start.origin) return null;
  const offset = {
    dx: Math.round(start.original.x - start.origin.x + x),
    dy: Math.round(start.original.y - start.origin.y + y),
  };
  mount.update(located(chart, id, offset));
  return offset;
}

/** Only the final offset enters the operation path. No engine anchor or responsive edit is replayed. */
export function SocialNote({
  chart,
  id,
  mount,
  box,
  scale,
}: {
  chart: ChartSpec;
  id: string;
  mount: MountedVisualization;
  box: Rect;
  scale: number;
}) {
  const { apply, state, commandDeps, closeEditGroup, applyLive, dispatch } = useEditor();
  const { social, active } = useSocial();
  const gesture = useRef<Gesture | null>(null);
  const note = textNoteOf(chart, id);
  if (!note) return null;
  const group = `social:${active.id}:${social.scope}:${id}`;
  function cancel() {
    gesture.current = null;
    mount.update(chart);
  }
  function commit(offset: Offset | null, keyboard = false) {
    const now = commandDeps.getState();
    gesture.current = null;
    if (
      !offset ||
      now.history.present !== state.history.present ||
      now.social !== social ||
      now.access !== 'owner' ||
      now.routeStep !== 'visualize'
    ) {
      cancel();
      return;
    }
    const index = chart.annotations?.findIndex((n) => n.id === id) ?? -1;
    const path = `/annotations/${index}`;
    const call =
      social.scope === 'size'
        ? {
            name: 'social.setNoteOffset' as const,
            input: { target: active, annotationId: id, ...offset },
          }
        : canvasEditCall(
            state.history.present.spec,
            { type: 'annotation', index, path },
            { ops: [{ op: 'set', path: `${path}/offset`, value: offset, expect: { id } }] },
            () => crypto.randomUUID(),
          )?.call;
    if (!call || !(keyboard ? applyLive(call, group) : apply(call))) {
      cancel();
      if (keyboard)
        dispatch({
          type: 'noticeShown',
          tone: 'warning',
          message: 'This note cannot move farther. Check the size and note placement.',
        });
    }
  }
  function move(event: PointerEvent<HTMLButtonElement>, finish: boolean) {
    const start = gesture.current;
    if (!start || event.pointerId !== start.pointerId) return;
    if (start.mount !== mount || start.scale !== scale) {
      cancel();
      return;
    }
    const x = (event.clientX - start.x) / scale;
    const y = (event.clientY - start.y) / scale;
    if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) {
      if (finish) cancel();
      return;
    }
    const offset = displace(mount, chart, id, start, x, y);
    if (finish) commit(offset);
  }
  return (
    <button
      type="button"
      aria-label={`Move label ${note.text}`}
      className="absolute touch-none cursor-grab rounded-xs hover:ring-1 hover:ring-accent focus-visible:focus-ring active:cursor-grabbing"
      style={{ left: box.x - 3, top: box.y - 3, width: box.width + 6, height: box.height + 6 }}
      onPointerDown={(event) => {
        if (event.button !== 0 || gesture.current) return;
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = {
          pointerId: event.pointerId,
          mount,
          scale,
          x: event.clientX,
          y: event.clientY,
          original: box,
        };
      }}
      onPointerMove={(event) => move(event, false)}
      onPointerUp={(event) => move(event, true)}
      onLostPointerCapture={() => {
        if (gesture.current) cancel();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && gesture.current) {
          cancel();
          return;
        }
        if (
          gesture.current ||
          !['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(event.key)
        )
          return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const x = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
        const y = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
        commit(displace(mount, chart, id, { pointerId: 0, x: 0, y: 0, original: box }, x, y), true);
      }}
      onKeyUp={() => closeEditGroup(group)}
      onBlur={() => closeEditGroup(group)}
    />
  );
}
