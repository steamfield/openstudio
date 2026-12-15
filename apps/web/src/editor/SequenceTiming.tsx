/** Numeric timing and list actions for the selected destination. */
import type { SequenceSpec, SequenceStep } from '@opendata-ai/openchart-core';
import type { StepEdit } from '@openstudio/core/operations/sequence-edit';
import { useState } from 'react';
import { Button, Field, NumberField, Segmented, Switch, TextField } from '../ui';
import { useEditor } from './EditorProvider';

export function Seconds({
  label,
  value,
  change,
}: {
  label: string;
  value: number;
  change: (ms: number) => void;
}) {
  return (
    <Field label={label}>
      <NumberField
        label={`${label} in seconds`}
        unit="s"
        value={value / 1000}
        step={0.001}
        minValue={0}
        isRequired
        onChange={(n) => {
          if (n !== null) change(Math.round(n * 1000));
        }}
      />
    </Field>
  );
}

/** List changes use stable IDs so moving a step never changes what it shows. */
export function SequenceTiming({
  step,
  sequence,
  choose,
  openView,
  moveFollowing,
  setMove,
}: {
  step: SequenceStep;
  sequence: SequenceSpec;
  choose: (id: string | null) => void;
  openView?: () => void;
  moveFollowing: boolean;
  setMove: (value: boolean) => void;
}) {
  const { applyInDialog } = useEditor();
  const [problem, setProblem] = useState('');
  const [name, setName] = useState<string>();
  const index = sequence.steps.indexOf(step);
  const previous = sequence.steps[index - 1];
  const end = previous ? previous.atMs + previous.durationMs : (sequence.intro?.durationMs ?? 0);
  const edit = (change: Omit<StepEdit, 'stepId'>) => {
    const result = applyInDialog({ name: 'sequence.edit', input: { stepId: step.id, ...change } });
    setProblem(result.ok ? '' : result.message);
    if (result.ok && change.delete) choose(previous?.id ?? 'intro');
    if (result.ok && change.duplicateAs) choose(change.duplicateAs);
  };
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="type-label-strong truncate">Editing step · {step.name ?? step.id}</span>
        {openView && <Button onPress={openView}>Edit view</Button>}
      </div>
      <Field label="Step name">
        <TextField
          label="Step name"
          value={name ?? step.name ?? step.id}
          onChange={setName}
          onBlur={() => {
            if (name !== undefined && name.trim() !== (step.name ?? step.id))
              edit({ name: name.trim() });
            setName(undefined);
          }}
        />
      </Field>
      <Seconds label="Start" value={step.atMs} change={(atMs) => edit({ atMs, moveFollowing })} />
      <Seconds
        label="Hold before"
        value={step.atMs - end}
        change={(delay) => edit({ atMs: end + delay, moveFollowing })}
      />
      <Seconds
        label="Duration"
        value={step.durationMs}
        change={(durationMs) => edit({ durationMs, moveFollowing })}
      />
      <Field label="Easing">
        <Segmented
          label="Easing"
          value={step.ease ?? 'smooth'}
          options={[
            { label: 'Smooth', value: 'smooth' },
            { label: 'Gentle', value: 'gentle' },
          ]}
          onChange={(ease) => edit({ ease })}
        />
      </Field>
      {index < sequence.steps.length - 1 && (
        <Switch label="Move following steps too" value={moveFollowing} onChange={setMove} />
      )}
      {problem && (
        <p role="alert" className="type-caption text-danger">
          {problem}
        </p>
      )}
      <div className="grid grid-cols-2 gap-1">
        <Button isDisabled={!previous} onPress={() => edit({ before: previous.id })}>
          Move earlier
        </Button>
        <Button
          isDisabled={index === sequence.steps.length - 1}
          onPress={() => edit({ before: sequence.steps[index + 2]?.id ?? null })}
        >
          Move later
        </Button>
        <Button onPress={() => edit({ duplicateAs: crypto.randomUUID() })}>Duplicate</Button>
        <Button onPress={() => edit({ delete: true })}>Delete step</Button>
      </div>
    </>
  );
}
