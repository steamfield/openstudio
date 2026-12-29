/** Lets the author choose comparison fields on the open chart without calling the model. */
import type { CompareInput } from '@openstudio/core/assistant/compare';
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { fieldType } from '@openstudio/core/document';
import { preparationProblem } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { useMemo, useState } from 'react';
import { Button, Disclosure, Field, Select } from '../ui';

/** Uses the same chart and editing access as the composer. */
export interface CompareValuesProps {
  project: StudioProject;
  disabled: boolean;
  onCompare(input: CompareInput): void;
}

function choices(project: StudioProject) {
  const { data, fields } = project.spec;
  const hidden = withheldColumns(project).rows;
  const columns = [...new Set(data.flatMap(Object.keys))].filter((name) => !hidden.has(name));
  const numbers = columns.filter((name) => fieldType(data, name, fields) === 'number');
  const period = columns.find((name) => /^(year|month|date|time|period)$/i.test(name));
  const label = columns.find((name) => name !== period && !numbers.includes(name)) ?? columns[0];
  const time = period ?? columns.find((name) => name !== label);
  const layout: CompareInput['shape'] = period ? 'long' : 'wide';
  return { columns, numbers, label, time, layout };
}

function periods(project: StudioProject, time: string) {
  const values = new Set<string>();
  for (const row of project.spec.data) {
    const cell = row[time];
    if ((typeof cell === 'string' || typeof cell === 'number') && String(cell).trim())
      values.add(String(cell));
  }
  return [...values].sort(new Intl.Collator('en', { numeric: true }).compare);
}

function picker(
  label: string,
  names: string[],
  value: string,
  onChange: (value: string) => void,
  single = false,
) {
  const options = names.map((name) => ({ label: name, value: name }));
  if (single) options.unshift({ label: 'Single series', value: '' });
  return (
    <Field label={label}>
      <Select label={label} options={options} value={value ?? null} onChange={onChange} />
    </Field>
  );
}

type Columns = ReturnType<typeof choices>;

function initialFields(
  { columns, numbers, label, time }: Columns,
  shape: CompareInput['shape'],
): CompareInput {
  const defaults = {
    label,
    measure: 'percent',
    ranking: 'largestGain',
    start: '',
    end: '',
  } as const;
  if (shape === 'wide') return { ...defaults, shape };
  const value = numbers.find((name) => name !== time) ?? numbers[0];
  return {
    ...defaults,
    shape,
    label:
      label !== time && label !== value
        ? label
        : columns.find((name) => name !== time && name !== value),
    time: time ?? '',
    value,
  };
}

const layouts = [
  { value: 'wide', label: 'Separate columns' },
  { value: 'long', label: 'One time column' },
] as const;
const measures = [
  { value: 'percent', label: 'Percentage' },
  { value: 'absolute', label: 'Absolute' },
] as const;
const rankings = [
  { value: 'largestGain', label: 'Largest gain' },
  { value: 'largestDecline', label: 'Largest decline' },
  { value: 'all', label: 'All changes' },
] as const;

function columnPickers(
  fields: Columns,
  input: CompareInput,
  setInput: (input: CompareInput) => void,
) {
  const layout = (shape: CompareInput['shape']) =>
    setInput({
      ...initialFields({ ...fields, label: input.label ?? fields.label }, shape),
      measure: input.measure,
      ranking: input.ranking,
    });
  return (
    <>
      <Field label="Layout">
        <Select label="Layout" options={layouts} value={input.shape} onChange={layout} />
      </Field>
      {input.shape === 'wide' &&
        picker('Label', fields.columns, input.label, (label) => setInput({ ...input, label }))}
      {input.shape === 'long' && (
        <>
          {picker(
            'Label',
            fields.columns.filter((name) => name !== input.time),
            input.label ?? '',
            (label) => setInput({ ...input, label: label || undefined }),
            true,
          )}
          {picker('Time', fields.columns, input.time, (time) =>
            setInput({
              ...input,
              time,
              label: input.label === time ? undefined : input.label,
              start: '',
              end: '',
            }),
          )}
          {picker('Value', fields.numbers, input.value, (value) => setInput({ ...input, value }))}
        </>
      )}
    </>
  );
}

function rankingPickers(input: CompareInput, setInput: (input: CompareInput) => void) {
  return (
    <>
      <Field label="Measure">
        <Select
          label="Measure"
          options={measures}
          value={input.measure}
          onChange={(measure) => setInput({ ...input, measure })}
        />
      </Field>
      <Field label="Ranking">
        <Select
          label="Ranking"
          options={rankings}
          value={input.ranking}
          onChange={(ranking) => setInput({ ...input, ranking })}
        />
      </Field>
    </>
  );
}

function ComparisonFields({ project, onCompare, disabled }: CompareValuesProps) {
  const fields = useMemo(() => choices(project), [project]);
  const [input, setInput] = useState(() => initialFields(fields, fields.layout));
  const time = input.shape === 'long' ? input.time : undefined;
  const options = useMemo(
    () =>
      time === undefined
        ? fields.numbers
        : fields.columns.includes(time)
          ? periods(project, time)
          : [],
    [fields, project, time],
  );
  const start = options.includes(input.start) ? input.start : options[0];
  const end = options.includes(input.end) ? input.end : (options.at(-1) ?? '');
  const ready =
    (input.label === undefined || fields.columns.includes(input.label)) &&
    start &&
    end &&
    start !== end &&
    (input.shape === 'wide' || fields.numbers.includes(input.value));
  return (
    <div className="flex flex-col gap-2 type-body">
      {columnPickers(fields, input, setInput)}
      {picker('Start', options, start, (start) => setInput({ ...input, start }))}
      {picker('End', options, end, (end) => setInput({ ...input, end }))}
      {rankingPickers(input, setInput)}
      {!ready && (
        <p className="type-label">Choose a label, numeric values and two different periods.</p>
      )}
      <Button isDisabled={disabled || !ready} onPress={() => onCompare({ ...input, start, end })}>
        Calculate
      </Button>
    </div>
  );
}

/** Opens the field choices only on demand so a closed tray never scans the table. */
export function CompareValues(props: CompareValuesProps) {
  const [open, setOpen] = useState(false);
  const problem = open && preparationProblem(props.project);
  return (
    <div className="px-3 overflow-y-auto shrink-0 max-h-[50%]">
      <Disclosure label="Compare values" isExpanded={open} onExpandedChange={setOpen}>
        {problem ? (
          <p className="type-body">{problem}</p>
        ) : (
          open && (
            <ComparisonFields
              {...props}
              onCompare={(input) => {
                props.onCompare(input);
                setOpen(false);
              }}
            />
          )
        )}
      </Disclosure>
    </div>
  );
}
