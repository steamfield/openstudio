/** Edit one settled view while the saved project remains available for cancel. */
import type {
  SequenceAnnotation,
  SequenceSpec,
  SequenceStep,
  SequenceValue,
  SequenceViewSpec,
} from '@opendata-ai/openchart-core';
import { chartOf } from '@openstudio/core/spec-kind';
import { useState } from 'react';
import { Button, Checkbox, Field, NumberField, Segmented, Switch, TextField } from '../ui';
import { useEditor } from './EditorProvider';
import { SequenceNote, viewers } from './SequenceNotes';
import { useSequenceData } from './SequencePoint';

interface SequenceViewProps {
  sequence: SequenceSpec;
  step: SequenceStep;
  series: string[];
  finish: (id?: string) => void;
}

/** Edit a complete destination. A shared annotation is copied only when its content changes. */
export function SequenceViewEditor({ sequence, step, series, finish }: SequenceViewProps) {
  const { spec, applyInDialog } = useEditor();
  const data = useSequenceData(spec);
  const [view, setView] = useState(step.spec);
  const [notes, setNotes] = useState(sequence.annotations ?? []);
  const [everywhere, setEverywhere] = useState(new Set<string>());
  const [error, setError] = useState('');
  const base = chartOf(spec)?.annotations ?? [];
  if (!data) return <Button onPress={() => finish()}>Cancel</Button>;
  const filter = view.transform?.[0].filter;
  const lines = filter ? ('equal' in filter ? [filter.equal] : filter.oneOf).map(String) : series;
  const changeLines = (values: string[]) => {
    const next = { ...view };
    const selected = values
      .map((v) => data.series.get(v))
      .filter((v): v is SequenceValue => v !== undefined);
    if (series.every((s) => values.includes(s))) delete next.transform;
    else
      next.transform = [
        {
          filter:
            selected.length === 1
              ? { field: data.field, equal: selected[0] }
              : { field: data.field, oneOf: selected },
        },
      ];
    setView(next);
  };
  const x = view.encoding?.x?.scale.domain;
  const y = view.encoding?.y?.scale.domain;
  const axis = (change: SequenceViewSpec['encoding']) => {
    const encoding = { ...view.encoding, ...change };
    if (!encoding.x) delete encoding.x;
    if (!encoding.y) delete encoding.y;
    const next: SequenceViewSpec = { ...view, encoding };
    if (!encoding.x && !encoding.y) delete next.encoding;
    setView(next);
  };
  const refs = view.annotations ?? [];
  const visible = (ref: string, isBase = false) =>
    refs.find((a) => a.ref === ref)?.visible ?? (isBase || refs.some((a) => a.ref === ref));
  const toggle = (ref: string, show: boolean, isBase = false) => {
    const annotations = refs.filter((a) => a.ref !== ref);
    if (show !== isBase) annotations.push(show ? { ref } : { ref, visible: false });
    setView({ ...view, annotations });
  };
  const save = () => {
    if (!lines.length) {
      setError('Choose at least one line.');
      return;
    }
    if (x && !(Date.parse(x[0]) < Date.parse(x[1]))) {
      setError('Enter a start date before the end date.');
      return;
    }
    if (Array.isArray(y) && !(y[0] < y[1])) {
      setError('The maximum must be greater than the minimum.');
      return;
    }
    const next = structuredClone(view);
    const changed: SequenceAnnotation[] = [];
    for (const note of notes) {
      if (!visible(note.id) || sequence.annotations?.includes(note)) continue;
      const copy =
        !everywhere.has(note.id) &&
        [sequence.intro, ...sequence.steps].some(
          (s) =>
            s !== step &&
            s?.spec?.annotations?.some((a) => a.ref === note.id && a.visible !== false),
        );
      const id = copy ? crypto.randomUUID() : note.id;
      if (copy) for (const a of next.annotations ?? []) if (a.ref === note.id) a.ref = id;
      changed.push({ ...note, id });
    }
    const result = applyInDialog({
      name: 'sequence.edit',
      input: { stepId: step.id, spec: next, ...(changed.length ? { annotations: changed } : {}) },
    });
    if (result.ok) finish(step.id);
    else
      setError(
        result.message.includes('.point')
          ? 'Choose a matching line and point date within this view.'
          : result.message,
      );
  };
  return (
    <div className="grid content-start gap-2">
      <p className="type-label-strong">Edit view · {step.name ?? step.id}</p>
      <div className="flex flex-wrap items-center gap-x-3">
        <Button variant="ghost" onPress={() => changeLines(series)}>
          All lines
        </Button>
        {series.map((name) => (
          <Checkbox
            key={name}
            label={name}
            value={lines.includes(name)}
            onChange={(show) =>
              changeLines(show ? [...lines, name] : lines.filter((v) => v !== name))
            }
          />
        ))}
      </div>
      <Field label="Y axis">
        <Segmented
          label="Y axis"
          value={y === 'filtered' ? 'fit' : y ? 'custom' : 'chart'}
          options={[
            { value: 'chart', label: 'Chart' },
            { value: 'fit', label: 'Fit' },
            { value: 'custom', label: 'Custom' },
          ]}
          onChange={(choice) =>
            axis({
              y:
                choice === 'chart'
                  ? undefined
                  : {
                      scale: {
                        domain: choice === 'fit' ? 'filtered' : [0, 100],
                        nice: false,
                        zero: false,
                      },
                    },
            })
          }
        />
      </Field>
      {y === 'filtered' && (
        <p className="type-caption text-muted">Fit shown lines across all dates.</p>
      )}
      {Array.isArray(y) &&
        (['Minimum', 'Maximum'] as const).map((label, i) => (
          <Field key={label} label={label}>
            <NumberField
              label={label}
              value={y[i]}
              onChange={(v) => {
                if (v !== null)
                  axis({
                    y: { scale: { ...view.encoding?.y?.scale, domain: i ? [y[0], v] : [v, y[1]] } },
                  });
              }}
            />
          </Field>
        ))}
      <Switch
        label="Zoom to dates"
        value={!!x}
        onChange={(yes) => axis({ x: yes ? { scale: { domain: ['', ''] } } : undefined })}
      />
      {x &&
        ['From date', 'To date'].map((label, i) => (
          <Field key={label} label={label}>
            <TextField
              label={label}
              value={x[i]}
              onChange={(v) => axis({ x: { scale: { domain: i ? [x[0], v] : [v, x[1]] } } })}
            />
          </Field>
        ))}
      {base.map(
        (a) =>
          a.id && (
            <Switch
              key={a.id}
              label={a.type === 'text' ? a.text : (a.label ?? a.id)}
              value={visible(a.id, true)}
              onChange={(show) => {
                if (a.id) toggle(a.id, show, true);
              }}
            />
          ),
      )}
      {notes.map((note) => (
        <div key={note.id} className="grid gap-1">
          <Switch
            label={note.type === 'text' ? 'Show point note' : `Show ${note.label ?? note.type}`}
            value={visible(note.id)}
            onChange={(show) => toggle(note.id, show)}
          />
          {visible(note.id) && (
            <SequenceNote
              note={note}
              shared={viewers(sequence, note.id)}
              all={everywhere.has(note.id)}
              changeAll={(all) => {
                const next = new Set(everywhere);
                if (all) next.add(note.id);
                else next.delete(note.id);
                setEverywhere(next);
              }}
              data={data}
              lines={lines}
              domain={x}
              change={(updated) => setNotes(notes.map((n) => (n.id === note.id ? updated : n)))}
            />
          )}
        </div>
      ))}
      <div className="flex gap-2">
        <Button
          isDisabled={!lines.length}
          onPress={() => {
            const id = crypto.randomUUID();
            setNotes([
              ...notes,
              {
                id,
                type: 'text',
                text: '',
                point: {
                  and: [
                    { field: data.field, equal: data.series.get(lines[0]) ?? lines[0] },
                    { field: data.x, equal: '' },
                  ],
                },
              },
            ]);
            toggle(id, true);
          }}
        >
          Add note
        </Button>
        <Button
          onPress={() => {
            const id = crypto.randomUUID();
            setNotes([
              ...notes,
              { id, type: 'range', label: 'Range', x1: x?.[0] ?? '', x2: x?.[1] ?? '' },
            ]);
            toggle(id, true);
          }}
        >
          Add range
        </Button>
      </div>
      {error && (
        <p role="alert" className="type-caption text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onPress={() => finish()}>Cancel</Button>
        <Button variant="primary" onPress={save}>
          Save view
        </Button>
      </div>
    </div>
  );
}
