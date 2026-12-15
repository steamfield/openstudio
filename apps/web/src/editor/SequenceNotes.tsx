/** Author annotations in a draft. Shared definitions remain untouched until Save view. */
import type { SequenceAnnotation, SequenceSpec, SequenceValue } from '@opendata-ai/openchart-core';
import { Button, Field, NumberField, Select, Switch, TextField } from '../ui';
import { pointValue, SequencePoint, type useSequenceData } from './SequencePoint';

type Data = NonNullable<ReturnType<typeof useSequenceData>>;

/** The views that use a note, including an opening view that explicitly names it. */
export function viewers(sequence: SequenceSpec, id: string) {
  return [{ id: 'intro', name: 'Intro', spec: sequence.intro?.spec }, ...sequence.steps]
    .filter((s) => s.spec?.annotations?.some((a) => a.ref === id && a.visible !== false))
    .map((s) => s.name ?? s.id);
}

/** A temporary note can be changed for this step or every destination that references it. */
export function SequenceNote({
  note,
  change,
  domain,
  lines,
  data,
  shared,
  all,
  changeAll,
}: {
  note: SequenceAnnotation;
  change: (note: SequenceAnnotation) => void;
  domain?: [string, string];
  lines: string[];
  data: Data;
  shared: string[];
  all: boolean;
  changeAll: (value: boolean) => void;
}) {
  const point = 'point' in note ? note.point : undefined;
  const line = String(
    point && pointValue(point, data.field) !== undefined ? pointValue(point, data.field) : lines[0],
  );
  const date = point ? pointValue(point, data.x) : undefined;
  function relink(next: string, when?: SequenceValue) {
    const equal = data.series.get(next);
    if (!('point' in note) || equal === undefined) return;
    change({
      ...note,
      point: {
        and: [
          { field: data.field, equal },
          { field: data.x, equal: when ?? '' },
        ],
      },
    });
  }
  return (
    <div className="grid gap-2 border-l border-line pl-2">
      {shared.length > 1 && (
        <>
          <p className="type-caption text-muted">
            Used in {shared.join(', ')}. Changes apply to{' '}
            {all ? 'all these steps' : 'this step only'}.
          </p>
          <Switch label="Edit everywhere" value={all} onChange={changeAll} />
        </>
      )}
      {note.type === 'range' && (
        <>
          <Field label="Range label">
            <TextField
              label="Range label"
              value={note.label ?? ''}
              onChange={(label) => change({ ...note, label })}
            />
          </Field>
          {(['x1', 'x2'] as const).map(
            (key, i) =>
              note[key] !== undefined && (
                <Field key={key} label={i ? 'Range end' : 'Range start'}>
                  <TextField
                    label={i ? 'Range end' : 'Range start'}
                    value={String(note[key])}
                    onChange={(value) => change({ ...note, [key]: value })}
                  />
                </Field>
              ),
          )}
        </>
      )}
      {note.type === 'text' && (
        <>
          <Field label="Note text">
            <TextField
              label="Note text"
              value={note.text}
              onChange={(text) => change({ ...note, text })}
            />
          </Field>
          {'point' in note ? (
            <>
              <Field label="Note line">
                <Select
                  label="Note line"
                  value={lines.includes(line) ? line : null}
                  options={lines.map((value) => ({ value, label: value }))}
                  onChange={(name) => relink(name)}
                />
              </Field>
              <SequencePoint
                data={data}
                line={line}
                domain={domain}
                date={date}
                change={(value) => relink(line, value)}
              />
              <Button
                variant="ghost"
                onPress={() => {
                  const { point, ...rest } = note;
                  const row = data.rows.find(
                    (row) => String(row[data.field]) === line && row[data.x] === date,
                  );
                  change({
                    ...rest,
                    x: String(date ?? domain?.[0] ?? ''),
                    y: Number(row?.[data.y] ?? 0),
                  });
                }}
              >
                Use fixed position
              </Button>
            </>
          ) : (
            <>
              <Field label="Note date">
                <TextField
                  label="Note date"
                  value={String(note.x)}
                  onChange={(x) => change({ ...note, x })}
                />
              </Field>
              <Field label="Value">
                <NumberField
                  label="Value"
                  value={Number(note.y)}
                  onChange={(y) => {
                    if (y !== null) change({ ...note, y });
                  }}
                />
              </Field>
              <Button
                variant="ghost"
                onPress={() => {
                  const { x, y, ...rest } = note;
                  change({
                    ...rest,
                    point: {
                      and: [
                        { field: data.field, equal: data.series.get(lines[0]) ?? lines[0] },
                        { field: data.x, equal: String(x) },
                      ],
                    },
                  });
                }}
              >
                Follow point
              </Button>
            </>
          )}
        </>
      )}
    </div>
  );
}
