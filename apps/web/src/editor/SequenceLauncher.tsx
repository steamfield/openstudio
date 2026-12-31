import { sequenceCapability } from '@opendata-ai/openchart-engine';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { useState } from 'react';
import { LazySurface } from '../app/LazySurface';
import { Button, DialogPresence, Field, Popover } from '../ui';
import { useEditor } from './EditorProvider';

const loadSteps = () => import('./SequenceSteps');

/** A base can require a full compile. Share the result across both entry points. */
const requirements = new WeakMap<SupportedSpec, string | null>();

function sequenceRequirement(spec: SupportedSpec): string | null {
  const cached = requirements.get(spec);
  if (cached !== undefined) return cached;
  const result = sequenceCapability(structuredClone(spec));
  let reason = null;
  if (!result.ok) {
    const { code, message, suggestion } = result.diagnostics[0];
    if (code === 'unsupported-chart')
      reason = 'Sequences need a single-panel line chart without layers.';
    else if (code === 'unsupported-encoding')
      reason =
        'Sequences need dates on the horizontal axis, numbers on the vertical axis and a color for each series.';
    else reason = `${message} ${suggestion}`;
    reason += ' For an entrance effect, choose Motion in Layout.';
  }
  requirements.set(spec, reason);
  return reason;
}

/** Keep saved steps editable even when the base can no longer play them. */
export function SequenceLauncher({ toolbar = false }: { toolbar?: boolean }) {
  const { state, spec } = useEditor();
  const sequence = state.history.present.sequence;
  const reason = sequence ? null : sequenceRequirement(spec);
  if (!toolbar) {
    return (
      <Field label="Sequence" layout={reason ? 'stack' : 'row'}>
        {reason ? (
          <p className="type-caption text-muted">{reason}</p>
        ) : (
          <SequenceControls toolbar={false} />
        )}
      </Field>
    );
  }
  if (!reason) return <SequenceControls toolbar />;
  return (
    <Popover label="Sequence requirements" trigger={<Button variant="ghost">Sequence info</Button>}>
      <p>{reason}</p>
    </Popover>
  );
}

function SequenceControls({ toolbar }: { toolbar: boolean }) {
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
      <DialogPresence>
        {open && (
          <LazySurface
            key={chartId}
            load={loadSteps}
            props={{ replay: open === 'play', close: () => setOpen(undefined) }}
          />
        )}
      </DialogPresence>
    </>
  );
}
