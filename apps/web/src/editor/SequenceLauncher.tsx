import { sequenceCapability } from '@opendata-ai/openchart-engine';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { useMemo, useState } from 'react';
import { LazySurface } from '../app/LazySurface';
import { Button, Popover } from '../ui';
import { useEditor } from './EditorProvider';

const loadSteps = () => import('./SequenceSteps');

/** Shown wherever an ineligible chart would otherwise offer Create sequence. */
export const SEQUENCE_REQUIREMENTS =
  'Sequences need dates on the horizontal axis, numbers on the vertical axis and a color for each series. For an entrance effect, choose Motion in Layout.';

/** One compile per base spec, shared by the toolbar and the Layout tab. */
const support = new WeakMap<SupportedSpec, ReturnType<typeof sequenceCapability>>();
function sequenceSupport(spec: SupportedSpec): ReturnType<typeof sequenceCapability> {
  let result = support.get(spec);
  if (!result) {
    result = sequenceCapability(structuredClone(spec));
    support.set(spec, result);
  }
  return result;
}

/** Whether OpenChart can play a timed sequence on the current base chart. */
export function useSequenceSupport(): boolean {
  const { spec } = useEditor();
  return useMemo(() => sequenceSupport(spec).ok, [spec]);
}

/** A keyboard-reachable panel that names what a sequence needs. */
function SequenceInfo() {
  return (
    <Popover label="Sequence requirements" trigger={<Button variant="ghost">Sequence info</Button>}>
      <p>{SEQUENCE_REQUIREMENTS}</p>
    </Popover>
  );
}

/**
 * Both entry points open the same read-only chart and timing inspector. A saved story always
 * keeps its editing path, even when a change left its base unable to play. An eligible chart
 * offers direct creation; an ineligible one explains the requirement instead.
 */
export function SequenceLauncher({ toolbar = false }: { toolbar?: boolean }) {
  const { state, chartId } = useEditor();
  const [open, setOpen] = useState<'steps' | 'play'>();
  const sequence = state.history.present.sequence;
  const supported = useSequenceSupport();
  if (!sequence && !supported)
    return toolbar ? (
      <SequenceInfo />
    ) : (
      <p className="type-caption text-muted">{SEQUENCE_REQUIREMENTS}</p>
    );
  return (
    <>
      <Button variant={toolbar ? 'ghost' : 'secondary'} onPress={() => setOpen('steps')}>
        {toolbar ? (sequence ? 'Steps' : 'Animate') : sequence ? 'Edit steps' : 'Create sequence'}
      </Button>
      {toolbar && sequence && (
        <Button variant="ghost" onPress={() => setOpen('play')}>
          Replay
        </Button>
      )}
      {open && (
        <LazySurface
          key={chartId}
          load={loadSteps}
          props={{ replay: open === 'play', close: () => setOpen(undefined) }}
        />
      )}
    </>
  );
}
