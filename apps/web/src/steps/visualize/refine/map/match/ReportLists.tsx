/**
 * The match report's lists in the board's order: several rows, matches two regions, not matched,
 * then the places left off the map. Each list shows only when it has places. A region another row
 * already matches reads "has a row" wherever a place could be matched to it.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import type { LoadedGeography, MatchReport } from '@openstudio/core/geography/types';
import { type JSX, useCallback, useMemo } from 'react';
import { AmbiguousGroup } from './AmbiguousGroup';
import { DuplicatesGroup } from './DuplicatesGroup';
import { IgnoredGroup } from './IgnoredGroup';
import type { FixAction } from './issue-fixes';
import { ownStateFirst, regionOptions, withTaken } from './region-options';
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

/**
 * The regions rows already match, which the region list marks "has a row": a place matched to one
 * of them makes two rows on one region, which the Several rows group then lists. The near-match
 * buttons read the same from the report's `taken`.
 */
function takenRegions(report: MatchReport): ReadonlySet<string> {
  return new Set([
    ...report.matched.map(({ featureId }) => featureId),
    ...report.duplicates.map(({ featureId }) => featureId),
  ]);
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
  const index = useMemo(() => featureIndex(geography.geo), [geography]);
  const listed = useMemo(() => regionOptions(geography, index), [geography, index]);
  const options = useMemo(() => withTaken(listed, takenRegions(report)), [listed, report]);
  // The buttons read each region's own meta; a near match says "has a row" from the report.
  const byId = useMemo(() => new Map(listed.map((option) => [option.value, option])), [listed]);
  const regionsFor = useCallback(
    (place: string) => ownStateFirst(options, place, index, geography.keyParts),
    [options, index, geography.keyParts],
  );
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
        <AmbiguousGroup places={report.ambiguous} regions={byId} mapPress={mapPress} />
      )}
      {report.unmatched.length > 0 && (
        <UnmatchedGroup
          places={report.unmatched}
          regionsFor={regionsFor}
          regions={byId}
          mapPress={mapPress}
        />
      )}
      {report.ignored.length > 0 && <IgnoredGroup places={report.ignored} mapPress={mapPress} />}
    </>
  );
}
