/**
 * The "Several rows" group: each region more than one row names, with those rows' values, then Sum
 * and Average, which add the Data step's summary as one undo step, with a line on which suits what.
 * OpenChart draws a region two rows name as no data, so the caption says the place is not colored
 * until the author chooses.
 */
import type { MatchReport } from '@openstudio/core/geography/types';
import type { JSX } from 'react';
import { Button } from '../../../../../ui';
import type { FixAction } from './issue-fixes';
import { MatchGroup, PlaceRow } from './MatchGroup';
import { RefusalNote } from './RefusalNote';

/** Props for {@link DuplicatesGroup}. */
export interface DuplicatesGroupProps {
  /** The report's regions that more than one row names. */
  duplicates: MatchReport['duplicates'];
  /** Each region's values, as written for the row note ("4.1 and 4.3"), by region id. */
  values: ReadonlyMap<string, string>;
  /** Sum and Average, when the map has a measure to combine. */
  actions: readonly FixAction[];
  /** Runs a combine action. */
  onAction(action: FixAction): void;
  /** The sentence a combine that did not apply left. */
  refusal: string | undefined;
}

/** What each combine suits, under the two buttons whichever comes first. */
const COMBINE_HELP = 'Sum adds the rows, which suits counts. Average suits rates and percentages.';

/** The caption under Sum and Average, naming the one place or all of them. */
function uncoloredCaption(duplicates: MatchReport['duplicates']): string {
  const [only] = duplicates;
  const who = duplicates.length === 1 && only ? `${only.name} is` : 'These places are';
  return `${who} not colored until you choose. Either adds a step in Data that you can remove.`;
}

/** The regions with several rows, and the two ways to combine them. */
export function DuplicatesGroup({
  duplicates,
  values,
  actions,
  onAction,
  refusal,
}: DuplicatesGroupProps): JSX.Element {
  return (
    <MatchGroup title="Several rows" count={duplicates.length}>
      {duplicates.map(({ featureId, name, rows }) => (
        <PlaceRow
          key={featureId}
          title={`${rows} rows for ${name}`}
          note={values.get(featureId)}
          divided={false}
        />
      ))}
      {actions.length > 0 && (
        <div className="grid gap-1">
          <div className="flex flex-wrap gap-2">
            {actions.map((action) => (
              <Button key={action.label} onPress={() => onAction(action)}>
                {action.label}
              </Button>
            ))}
          </div>
          <p className="type-caption text-muted">{COMBINE_HELP}</p>
          <p className="type-caption text-muted">{uncoloredCaption(duplicates)}</p>
          <RefusalNote message={refusal} />
        </div>
      )}
    </MatchGroup>
  );
}
