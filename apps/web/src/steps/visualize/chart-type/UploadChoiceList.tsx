/**
 * A radio list whose rows carry more than a label, for the upload dialog's "Boundaries to use"
 * and "Region names are in": each row is a round radio, the name in mono, a line of sample
 * values from the file and, at its end, how many places it matches or why it cannot be chosen.
 * Built on React Aria's RadioGroup with the radio drawn as the design system's `RadioGroup` draws
 * it. Values from the file are shown as text only and cut to one line, the whole on hover.
 */
import { type JSX, useId } from 'react';
import { RadioGroup as AriaRadioGroup, Label, Radio } from 'react-aria-components';
import { classes } from '../../../ui';

/** One row of the list. */
export interface ChoiceRow {
  /** The value chosen, and the radio's accessible name: a field or a set's name. */
  value: string;
  /** The line under the name: sample values, or the set's shapes. */
  detail: string;
  /** What it matches ("8 of 10 places match"), or why it is disabled; shown at the row's end. */
  status?: string;
  /** True for a row that matches places, which sets its status in ink. */
  matches?: boolean;
  /** Shows the row but stops it being chosen; `status` says why. */
  isDisabled?: boolean;
}

/** Props for {@link UploadChoiceList}. */
export interface UploadChoiceListProps {
  /** The visible label above the rows and the group's accessible name. */
  label: string;
  rows: readonly ChoiceRow[];
  value: string | undefined;
  onChange: (value: string) => void;
}

const ROW_CLASSES =
  'group grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 ' +
  'border-b border-line py-1 text-ink transition-chrome outline-none data-hovered:bg-panel ' +
  'data-disabled:cursor-not-allowed data-disabled:text-muted data-disabled:data-hovered:bg-canvas';

const CIRCLE_CLASSES = classes(
  'grid size-icon shrink-0 place-content-center rounded-full border border-line-control bg-canvas',
  'transition-chrome group-data-hovered:not-group-data-selected:border-line-strong',
  'group-data-selected:border-ink group-data-selected:bg-ink group-data-focus-visible:focus-ring',
  'group-data-disabled:border-line group-data-disabled:bg-panel',
);

function ChoiceRadio({ row }: { row: ChoiceRow }): JSX.Element {
  const detailId = useId();
  return (
    <Radio
      value={row.value}
      isDisabled={row.isDisabled}
      aria-label={row.value}
      aria-describedby={detailId}
      className={ROW_CLASSES}
    >
      <span aria-hidden="true" className={CIRCLE_CLASSES}>
        <span className="size-2 rounded-full group-data-selected:bg-canvas" />
      </span>
      <span className="grid min-w-0">
        <span className="type-data truncate" title={row.value}>
          {row.value}
        </span>
        <span id={detailId} className="type-caption truncate text-muted" title={row.detail}>
          {row.detail}
          {row.status ? <span className="sr-only">. {row.status}</span> : null}
        </span>
      </span>
      {row.status && (
        <span
          aria-hidden="true"
          className={classes(
            'type-caption whitespace-nowrap',
            row.matches ? 'text-ink' : 'text-muted',
          )}
        >
          {row.status}
        </span>
      )}
    </Radio>
  );
}

/** The labelled radio list. */
export function UploadChoiceList({
  label,
  rows,
  value,
  onChange,
}: UploadChoiceListProps): JSX.Element {
  return (
    <AriaRadioGroup value={value ?? null} onChange={onChange} className="grid border-t border-line">
      <Label className="type-label pt-2 pb-1 text-ink-2">{label}</Label>
      {rows.map((row) => (
        <ChoiceRadio key={row.value} row={row} />
      ))}
    </AriaRadioGroup>
  );
}
