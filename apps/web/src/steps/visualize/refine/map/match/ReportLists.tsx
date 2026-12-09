/**
 * The match report's lists in the board's order: several rows, matches two regions, not matched,
 * then the places left off the map. Each list shows only when it has places.
 */
import type { LoadedGeography, MatchReport } from '@openstudio/core/geography/types';
import { type JSX, useMemo } from 'react';
import { AmbiguousGroup } from './AmbiguousGroup';
import { DuplicatesGroup } from './DuplicatesGroup';
import { IgnoredGroup } from './IgnoredGroup';
import type { FixAction } from './issue-fixes';
import { regionNames, regionOptions } from './region-options';
import { UnmatchedGroup } from './UnmatchedGroup';
import type { MapPress } from './use-map-press';

/** The control name a combine press leaves its refusal under. */
export const COMBINE_CONTROL = 'combine';

/** Props for {@link ReportLists}. */
export interface ReportListsProps {
  report: MatchReport;
  /** The loaded set, whose regions the Combobox lists and whose names the buttons read. */
  geography: LoadedGeography;
  /** Whether the several-rows list shows; a several-rows note replaces it. */
  showsDuplicates: boolean;
  /** Each duplicated region's values, by region id. */
  duplicateValues: ReadonlyMap<string, string>;
  /** Sum and Average for the several-rows list. */
  combineActions: readonly FixAction[];
  /** Runs a combine action. */
  onAction(action: FixAction): void;
  mapPress: MapPress;
}

/** The report's lists, each with its fixes. */
export function ReportLists({
  report,
  geography,
  showsDuplicates,
  duplicateValues,
  combineActions,
  onAction,
  mapPress,
}: ReportListsProps): JSX.Element {
  const regions = useMemo(() => regionOptions(geography), [geography]);
  const names = useMemo(() => regionNames(geography), [geography]);
  return (
    <>
      {showsDuplicates && report.duplicates.length > 0 && (
        <DuplicatesGroup
          duplicates={report.duplicates}
          values={duplicateValues}
          actions={combineActions}
          onAction={onAction}
          refusal={mapPress.refusalFor(COMBINE_CONTROL)}
        />
      )}
      {report.ambiguous.length > 0 && (
        <AmbiguousGroup places={report.ambiguous} names={names} mapPress={mapPress} />
      )}
      {report.unmatched.length > 0 && (
        <UnmatchedGroup places={report.unmatched} regions={regions} mapPress={mapPress} />
      )}
      {report.ignored.length > 0 && <IgnoredGroup places={report.ignored} mapPress={mapPress} />}
    </>
  );
}
