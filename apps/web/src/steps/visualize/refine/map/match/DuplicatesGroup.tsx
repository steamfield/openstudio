/** Regions that need a single value, with the proposed repair below them. */
import type { MatchReport } from '@openstudio/core/geography/types';
import type { ReactNode } from 'react';
import { MatchGroup, PlaceRow } from './MatchGroup';

export function DuplicatesGroup({
  duplicates,
  values,
  children,
}: {
  duplicates: MatchReport['duplicates'];
  values: ReadonlyMap<string, string>;
  children: ReactNode;
}) {
  const [first] = duplicates;
  const subject =
    duplicates.length === 1 && first
      ? `${first.name} needs one value.`
      : 'These places need one value each.';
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
      <p className="type-caption text-muted">{subject} Preview a summary for the whole table.</p>
      {children}
    </MatchGroup>
  );
}
