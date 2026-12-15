/** The widths are proportional to transition time. Empty space is a hold. */
import type { SequenceSpec, SequenceStep } from '@opendata-ai/openchart-core';
import { type PointerEvent, useState } from 'react';
import { useEditor } from './EditorProvider';

type Drag = {
  id: string;
  field: 'atMs' | 'durationMs';
  x: number;
  value: number;
  origin: number;
  scale: number;
};

/** Preview a drag locally. Commit once on release, or use the same fields with the keyboard. */
export function SequenceTimeline({
  sequence,
  duration,
  selected,
  choose,
  time,
  moveFollowing,
  report,
}: {
  sequence: SequenceSpec;
  duration: number;
  selected: string | null;
  choose: (id: string) => void;
  time: number;
  moveFollowing: boolean;
  report: (message: string) => void;
}) {
  const { applyInDialog } = useEditor();
  const [drag, setDrag] = useState<Drag>();
  const active = sequence.steps.find((s) => s.id === drag?.id);
  const shift = active && drag ? drag.value - drag.origin : 0;
  const percent = (ms: number) => `${(100 * ms) / Math.max(1, duration)}%`;
  const change = (step: SequenceStep, field: Drag['field'], value: number) => {
    if (value === step[field]) return;
    const result = applyInDialog({
      name: 'sequence.edit',
      input: {
        stepId: step.id,
        [field]: value,
        moveFollowing: moveFollowing && step.id === selected,
      },
    });
    report(result.ok ? '' : result.message);
  };
  const position = (event: PointerEvent<SVGRectElement>, value: Drag) =>
    Math.max(0, value.origin + Math.round(((event.clientX - value.x) * value.scale) / 50) * 50);
  function handle(step: SequenceStep, field: Drag['field']) {
    const title = step.name ?? step.id;
    return {
      role: 'slider',
      tabIndex: 0,
      'aria-label': `${field === 'atMs' ? 'Move' : 'Resize'} ${title}`,
      'aria-valuenow': step[field] / 1000,
      'aria-valuetext': `${step[field] / 1000} seconds`,
      'aria-valuemin': 0,
      'aria-valuemax': Math.max(duration, step[field]) / 1000,
      onKeyDown: (event: React.KeyboardEvent<SVGRectElement>) => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const delta = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 100 : -100;
        if (selected !== step.id) choose(step.id);
        change(step, field, Math.max(0, step[field] + delta));
      },
      onPointerDown: (event: PointerEvent<SVGRectElement>) => {
        if (!event.isPrimary || event.button !== 0) return;
        const rect = event.currentTarget;
        const width = rect.ownerSVGElement?.getBoundingClientRect().width;
        if (!width) return;
        rect.setPointerCapture(event.pointerId);
        if (selected !== step.id) choose(step.id);
        setDrag({
          id: step.id,
          field,
          x: event.clientX,
          scale: duration / width,
          value: step[field],
          origin: step[field],
        });
      },
      onPointerMove: (e: PointerEvent<SVGRectElement>) => {
        if (drag && e.currentTarget.hasPointerCapture(e.pointerId))
          setDrag({ ...drag, value: position(e, drag) });
      },
      onPointerUp: (e: PointerEvent<SVGRectElement>) => {
        if (drag && drag.id === step.id && e.currentTarget.hasPointerCapture(e.pointerId))
          change(step, field, position(e, drag));
        setDrag(undefined);
      },
      onLostPointerCapture: () => setDrag(undefined),
    };
  }
  return (
    <div className="grid gap-1">
      <div className="type-caption flex items-center justify-between text-muted">
        <span>0 s</span>
        {active && drag ? (
          <span>
            {active.name ?? active.id} · {drag.field === 'atMs' ? 'Start' : 'Duration'}{' '}
            {drag.value / 1000} s
          </span>
        ) : (
          <span>Drag a bar to move it, or its end to resize.</span>
        )}
        <span>{duration / 1000} s</span>
      </div>
      <svg aria-label="Step timing" width="100%" height="26" className="overflow-visible bg-panel">
        <rect
          y="4"
          height="18"
          width={percent(sequence.intro?.durationMs ?? 0)}
          className="fill-muted"
        />
        {sequence.steps.map((step) => {
          const follows = active && moveFollowing && step.atMs > active.atMs;
          const start =
            step.atMs + (follows || (active === step && drag?.field === 'atMs') ? shift : 0);
          const length =
            step.durationMs + (active === step && drag?.field === 'durationMs' ? shift : 0);
          return (
            <g key={step.id}>
              <rect
                {...handle(step, 'atMs')}
                x={percent(start)}
                y="3"
                height="20"
                width={percent(Math.max(duration / 130, length))}
                className={`touch-none cursor-grab focus-visible:focus-ring ${step.id === selected ? 'fill-accent' : 'fill-ink-2'}`}
              />
              <rect
                {...handle(step, 'durationMs')}
                x={percent(start + length)}
                transform="translate(-5 0)"
                y="2"
                width="7"
                height="22"
                className="touch-none cursor-ew-resize fill-ink focus-visible:focus-ring"
              />
            </g>
          );
        })}
        <line
          x1={percent(time)}
          x2={percent(time)}
          y1="0"
          y2="26"
          className="pointer-events-none stroke-danger"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}
