/**
 * The geography picker's notices: what the last press came to, and each data check for the chosen
 * set with its fix (a place column select, the better set, or a trip to Data).
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import type { JSX } from 'react';
import { Button, Notice, Select } from '../../../ui';
import type { PickerSet } from './geography-ranking';

/** What the last press came to, while the dialog shows it. */
export type Outcome = { kind: 'not-loaded' | 'refused'; id: BundledGeographyId; message: string };

/** A refusal or a failed load from the last press, with Try again for a load. */
export function OutcomeNotice({
  outcome,
  onRetry,
}: {
  outcome: Outcome;
  onRetry: () => void;
}): JSX.Element {
  if (outcome.kind === 'refused') return <Notice tone="danger" title={outcome.message} />;
  return (
    <Notice
      tone="danger"
      title={outcome.message}
      actions={<Button onPress={onRetry}>Try again</Button>}
    >
      The chart has not changed.
    </Notice>
  );
}

/** Props for {@link CheckNotice}. */
export interface CheckNoticeProps {
  issue: MapDataIssue;
  /** Every column of the table, offered by the place column select. */
  columns: readonly string[];
  sets: readonly PickerSet[];
  placeColumn: string | null;
  onPlaceColumn: (column: string) => void;
  onUseSet: (id: BundledGeographyId) => void;
  onGoToData: () => void;
}

/** One data check as a warning with its fix: a place column select, the better set, or Data. */
export function CheckNotice({
  issue,
  columns,
  sets,
  placeColumn,
  onPlaceColumn,
  onUseSet,
  onGoToData,
}: CheckNoticeProps): JSX.Element {
  const betterId = issue.fixes.find(({ kind }) => kind === 'change-geography')?.geography;
  const better = sets.find(({ id }) => id === betterId);
  const fix =
    issue.code === 'no-place-column' ? (
      <span className="flex w-full items-center gap-2">
        <span className="type-label shrink-0 text-ink-2">Places are in</span>
        <span className="w-48">
          <Select
            label="Places are in"
            placeholder="Choose a column"
            options={columns.map((column) => ({ value: column, label: column }))}
            value={placeColumn}
            onChange={onPlaceColumn}
          />
        </span>
      </span>
    ) : issue.code === 'other-geography' && better ? (
      <Button onPress={() => onUseSet(better.id)}>Use {better.name}</Button>
    ) : (
      <Button onPress={onGoToData}>Stack the place columns in Data</Button>
    );
  return <Notice tone="warning" title={issue.message} actions={fix} />;
}
