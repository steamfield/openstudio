import { useState } from 'react';
import { LazySurface } from '../app/LazySurface';
import { Button } from '../ui';
import { useEditor } from './EditorProvider';

const loadSteps = () => import('./SequenceSteps');

/** Both entry points open the same read-only chart and timing inspector. */
export function SequenceLauncher({ toolbar = false }: { toolbar?: boolean }) {
  const { state, chartId } = useEditor();
  const [open, setOpen] = useState<'steps' | 'play'>();
  const sequence = state.history.present.sequence;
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
