/**
 * The geography picker's notices: what the last press came to, and each data check for the chosen
 * set with its fix (the better set, a symbol map, or a trip to Data). The fix for `no-place-column`
 * is otherwise the place column fields right under the notices, which the dialog keeps in one place so focus stays on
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
  /** Switches the dialog to a symbol map; without it the `make-symbol-map` fix has no button. */
  onMakeSymbolMap?: () => void;
  /** Swaps the picker's latitude and longitude, the `swap-coordinates` fix. */
  onSwap?: () => void;
  onGoToData: () => void;
}

/**
 * One data check as a warning with its fix: the better set, a symbol map, swapped coordinates, or
 * Data. A
 * `no-place-column` without the symbol map fix, and a `county-needs-state`, have none here: their
 * fix is the place column fields under the notices.
 */
export function CheckNotice({
  issue,
  sets,
  onUseSet,
  onMakeSymbolMap,
  onSwap,
  onGoToData,
}: CheckNoticeProps): JSX.Element {
  const betterId = issue.fixes.find(({ kind }) => kind === 'change-geography')?.geography;
  const better = sets.find(({ id }) => id === betterId);
  const symbolMap = issue.fixes.some(({ kind }) => kind === 'make-symbol-map') && onMakeSymbolMap;
  const fix = symbolMap ? (
    <Button onPress={symbolMap}>Make a symbol map</Button>
  ) : issue.code === 'coordinates-swapped' ? (
    onSwap && <Button onPress={onSwap}>Swap latitude and longitude</Button>
  ) : issue.code === 'no-place-column' ||
    issue.code === 'county-needs-state' ||
    issue.code === 'outside-projection' ? undefined : issue.code === 'other-geography' && better ? (
    <Button onPress={() => onUseSet(better.id)}>Use {better.name}</Button>
  ) : issue.code === 'coordinates-text' ? (
    <Button onPress={onGoToData}>Go to Data</Button>
  ) : (
    <Button onPress={onGoToData}>Stack the place columns in Data</Button>
  );
  return <Notice tone="warning" title={issue.message} actions={fix} />;
}
