/**
 * The choice between the two readings of an ambiguous date column. Each reading is a button
 * whose name carries its sample dates, so the author sees what each choice would make of the column.
 */

import type { DateReading } from '@openstudio/core/reading/alternatives';
import type { DatePattern } from '@openstudio/core/reading/types';
import type { JSX } from 'react';
import { Button } from '../../ui';

/** What each pattern is called on its button. */
const READING_LABELS: Partial<Record<DatePattern, string>> = {
  'DD/MM/YYYY': 'Day first',
  'MM/DD/YYYY': 'Month first',
};

/** Props for {@link DateReadingPicker}. */
export interface DateReadingPickerProps {
  readings: readonly DateReading[];
  /** Called with the pattern the author picked. */
  onPick: (pattern: DatePattern) => void;
}

/**
 * One button per reading, named "Day first: 3 April 2020, 5 June 2021, 7 August 2022". The
 * samples are also drawn as wrapping text, so they fit a phone where the nowrap button would not.
 * @throws Never.
 */
export function DateReadingPicker({ readings, onPick }: DateReadingPickerProps): JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {readings.map(({ pattern, samples }) => {
        const label = READING_LABELS[pattern] ?? pattern;
        const list = samples.join(', ');
        return (
          <div key={pattern} className="flex min-w-0 flex-col items-start gap-1">
            <Button aria-label={`${label}: ${list}`} onPress={() => onPick(pattern)}>
              {label}
            </Button>
            <span aria-hidden="true" className="type-caption wrap-anywhere text-muted">
              {list}
            </span>
          </div>
        );
      })}
    </div>
  );
}
