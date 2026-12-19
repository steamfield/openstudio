/** The Edited filter's panel: a period, or a range of dates checked before it applies. */
import { useState } from 'react';
import { Button, RadioGroup, TextField } from '../ui';
import { EDITED_LABELS } from './FilterTokens';
import { editedBounds, InvalidDateRangeError } from './library-dates';
import type { EditedPeriod } from './query';

type Choice = 'any' | Exclude<EditedPeriod, object> | 'custom';

const OPTIONS = [
  { value: 'any', label: 'Any time' },
  ...(Object.keys(EDITED_LABELS) as (keyof typeof EDITED_LABELS)[]).map((value) => ({
    value,
    label: EDITED_LABELS[value],
  })),
  { value: 'custom', label: 'Choose dates' },
] as const satisfies readonly { value: Choice; label: string }[];

/** The refusal for a range that cannot be applied, or null when it can. */
function rangeProblem(from: string, to: string, now: number): string | null {
  try {
    const bounds = editedBounds({ from, to }, now);
    return bounds.from > bounds.to ? 'The first date is after the last date.' : null;
  } catch (cause) {
    if (cause instanceof InvalidDateRangeError) return cause.message;
    throw cause;
  }
}

/** Choices apply at once; a range waits for Apply so no half-typed date filters the list. */
export function EditedPanel({
  value,
  now,
  onChange,
}: {
  value: EditedPeriod | undefined;
  now: number;
  onChange: (next: EditedPeriod | undefined) => void;
}) {
  const range = typeof value === 'object' ? value : undefined;
  const [choosing, setChoosing] = useState(range !== undefined);
  const [from, setFrom] = useState(range?.from ?? '');
  const [to, setTo] = useState(range?.to ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const shown: Choice = choosing ? 'custom' : ((value as Exclude<EditedPeriod, object>) ?? 'any');
  return (
    <div className="grid gap-2">
      <RadioGroup
        label="Edited"
        options={OPTIONS}
        value={shown}
        onChange={(next) => {
          setChoosing(next === 'custom');
          if (next !== 'custom') onChange(next === 'any' ? undefined : next);
        }}
      />
      {choosing && (
        <form
          className="grid gap-2 border-t border-line pt-2"
          onSubmit={(event) => {
            event.preventDefault();
            const found = rangeProblem(from, to, now);
            setProblem(found);
            if (!found) onChange({ from, to });
          }}
        >
          <TextField label="From" placeholder="2026-03-01" value={from} onChange={setFrom} />
          <TextField label="To" placeholder="2026-03-09" value={to} onChange={setTo} />
          {problem && (
            <p role="alert" className="type-caption text-danger">
              {problem}
            </p>
          )}
          <Button type="submit">Apply dates</Button>
        </form>
      )}
    </div>
  );
}
