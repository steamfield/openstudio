import type {
  SequenceAnnotation,
  SequenceSpec,
  SequenceValue,
  SequenceViewSpec,
} from '@opendata-ai/openchart-core';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { useState } from 'react';
import { Button, Field, NumberField, Select, Switch, TextField } from '../ui';
import { useEditor } from './EditorProvider';
import { SequencePoint, useSequenceData } from './SequencePoint';

const changes = [
  { value: 'range', label: 'Highlight range' },
  { value: 'focus', label: 'Focus on one line' },
  { value: 'zoom', label: 'Zoom to dates' },
  { value: 'return', label: 'Return to chart' },
] as const;
type Change = (typeof changes)[number]['value'];

/** A new destination copies the prior view once. Cancelling never changes the chart. */
export function SequenceDraft({
  sequence,
  series,
  finish,
  preview,
}: {
  sequence: SequenceSpec;
  series: string[];
  finish: (id?: string) => void;
  preview: (call: TypedOperationCall, id: string) => string;
}) {
  const { spec, applyInDialog, state } = useEditor();
  const last = sequence.steps.at(-1);
  const end = last ? last.atMs + last.durationMs : (sequence.intro?.durationMs ?? 0);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Change>('focus');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState<SequenceValue>();
  const data = useSequenceData(spec);
  const filter = last?.spec.transform?.[0].filter;
  const eligible = filter
    ? ('equal' in filter ? [filter.equal] : filter.oneOf).map(String)
    : series;
  const [line, setLine] = useState(eligible[0]);
  const [fit, setFit] = useState(true);
  const [at, setAt] = useState(last ? Math.max(end, last.atMs + 2000) : Math.max(end, 3000));
  const [duration, setDuration] = useState(800);
  const [error, setError] = useState('');
  const add = (inspect: boolean) => {
    if (!data) return;
    const { field, x } = data;
    if ((kind === 'zoom' || kind === 'range') && !(Date.parse(from) < Date.parse(to))) {
      setError('Enter a start date before the end date, using YYYY-MM-DD.');
      return;
    }
    if (at < end || at === last?.atMs) {
      setError(`Start after ${last?.name ?? 'the intro'} ends at ${end / 1000} s.`);
      return;
    }
    const id = crypto.randomUUID();
    const title = name.trim() || changes.find((option) => option.value === kind)?.label || id;
    const view: SequenceViewSpec = structuredClone(last?.spec ?? sequence.intro?.spec ?? {});
    const annotations: SequenceAnnotation[] = [];
    const anchor = (annotation: SequenceAnnotation) => {
      annotations.push(annotation);
      view.annotations = [...(view.annotations ?? []), { ref: annotation.id }];
    };
    if (kind === 'range')
      anchor({ id: crypto.randomUUID(), type: 'range', x1: from, x2: to, label: title });
    if (kind === 'focus' || (kind === 'zoom' && note.trim())) {
      const equal = data.series.get(line);
      if (equal === undefined) {
        setError('Choose a line in the current chart.');
        return;
      }
      if (kind === 'focus') {
        view.transform = [{ filter: { field, equal } }];
        view.encoding = { ...view.encoding };
        if (fit) view.encoding.y = { scale: { domain: 'filtered', zero: false, nice: false } };
        else delete view.encoding.y;
      } else {
        if (date === undefined) {
          setError('Choose an observation for this line.');
          return;
        }
        anchor({
          id: crypto.randomUUID(),
          type: 'text',
          text: note.trim(),
          point: {
            and: [
              { field, equal },
              { field: x, equal: date },
            ],
          },
        });
      }
    }
    if (kind === 'zoom') view.encoding = { ...view.encoding, x: { scale: { domain: [from, to] } } };
    const step = {
      id,
      name: title,
      atMs: at,
      durationMs: duration,
      spec: kind === 'return' ? {} : view,
    };
    const notes = annotations.length ? { annotations } : {};
    const call: TypedOperationCall = state.history.present.sequence
      ? {
          name: 'sequence.edit',
          input: {
            stepId: id,
            insert: true,
            name: title,
            atMs: at,
            durationMs: duration,
            spec: step.spec,
            ...notes,
          },
        }
      : {
          name: 'sequence.set',
          input: { sequence: { ...sequence, steps: [step], ...notes } },
        };
    if (inspect) {
      setError(preview(call, id));
      return;
    }
    const result = applyInDialog(call);
    if (!result.ok) setError(result.message);
    else finish(id);
  };
  return (
    <div className="grid content-start gap-2">
      <p className="type-label-strong">Add step</p>
      <Field label="Step name">
        <TextField label="Step name" value={name} onChange={setName} autoFocus />
      </Field>
      <Field label="Change">
        <Select<Change>
          label="Change"
          value={kind}
          options={changes}
          onChange={(choice) => {
            setKind(choice);
            setDuration({ range: 400, focus: 800, zoom: 1000, return: 900 }[choice]);
          }}
        />
      </Field>
      <Field label="Start">
        <NumberField
          label="Start in seconds"
          value={at / 1000}
          step={0.001}
          minValue={0}
          unit="s"
          isRequired
          onChange={(n) => {
            if (n !== null) setAt(Math.round(n * 1000));
          }}
        />
      </Field>
      <Field label="Duration">
        <NumberField
          label="Duration in seconds"
          value={duration / 1000}
          step={0.001}
          minValue={0}
          unit="s"
          isRequired
          onChange={(n) => {
            if (n !== null) setDuration(Math.round(n * 1000));
          }}
        />
      </Field>
      {(kind === 'range' || kind === 'zoom') && (
        <>
          <Field label="From date">
            <TextField label="From date" value={from} onChange={setFrom} placeholder="YYYY-MM-DD" />
          </Field>
          <Field label="To date">
            <TextField label="To date" value={to} onChange={setTo} placeholder="YYYY-MM-DD" />
          </Field>
        </>
      )}
      {kind === 'zoom' && (
        <Field label="Point note">
          <TextField label="Point note" value={note} onChange={setNote} placeholder="Optional" />
        </Field>
      )}
      {(kind === 'focus' || (kind === 'zoom' && note.trim())) && (
        <Field label="Line">
          <Select
            label="Line"
            value={line}
            options={(kind === 'zoom' ? eligible : series).map((value) => ({
              value,
              label: value,
            }))}
            onChange={(value) => {
              setLine(value);
              setDate(undefined);
            }}
          />
        </Field>
      )}
      {kind === 'focus' && <Switch label="Fit y axis to this line" value={fit} onChange={setFit} />}
      {kind === 'zoom' && note.trim() && data && (
        <SequencePoint data={data} line={line} domain={[from, to]} date={date} change={setDate} />
      )}
      {error && (
        <p role="alert" className="type-caption text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onPress={() => finish()}>Cancel</Button>
        <Button onPress={() => add(true)}>Preview step</Button>
        <Button variant="primary" onPress={() => add(false)}>
          Add
        </Button>
      </div>
    </div>
  );
}
