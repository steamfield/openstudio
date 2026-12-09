/**
 * The geography picker's notices: what the last press came to, and each data check for the chosen
 * set with its fix (the better set, or a trip to Data). The fix for `no-place-column` is the place
 * column fields right under the notices, which the dialog keeps in one place so focus stays on
 * them once a column is chosen and the notice goes.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import type { JSX } from 'react';
import { Button, Notice } from '../../../ui';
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
  sets: readonly PickerSet[];
  onUseSet: (id: BundledGeographyId) => void;
  onGoToData: () => void;
}

/** One data check as a warning with its fix: the better set, or Data; none for `no-place-column`. */
export function CheckNotice({ issue, sets, onUseSet, onGoToData }: CheckNoticeProps): JSX.Element {
  const betterId = issue.fixes.find(({ kind }) => kind === 'change-geography')?.geography;
  const better = sets.find(({ id }) => id === betterId);
  const fix =
    issue.code === 'no-place-column' ? undefined : issue.code === 'other-geography' && better ? (
      <Button onPress={() => onUseSet(better.id)}>Use {better.name}</Button>
    ) : issue.code === 'coordinates-text' ? (
      <Button onPress={onGoToData}>Go to Data</Button>
    ) : (
      <Button onPress={onGoToData}>Stack the place columns in Data</Button>
    );
  return <Notice tone="warning" title={issue.message} actions={fix} />;
}
