/**
 * The geography picker's opening line, which says what its counts read: the place columns matched
 * against each set, or, for symbols placed by coordinates, the latitude and longitude columns
 * that put each row on the map. Column names are set strong.
 */
import type { Coordinates } from '@openstudio/core/chart-types/symbol-map';
import type { JSX } from 'react';

/** A column name as the line sets it. */
function Strong({ column }: { column: string | undefined }) {
  return <strong className="font-semibold text-ink">{column}</strong>;
}

/** "Counts are places matched from your State column." or "... County and State columns." */
export function CountedColumns({ columns }: { columns: readonly string[] }): JSX.Element {
  const [first, second] = columns;
  return (
    <p>
      Counts are places matched from your <Strong column={first} />
      {second === undefined ? (
        ' column.'
      ) : (
        <>
          {' '}
          and <Strong column={second} /> columns.
        </>
      )}
    </p>
  );
}

/** "1 row has no coordinates." or "2 rows have no coordinates.", agreeing with `count`. */
export function missingCoordinates(count: number): string {
  return count === 1 ? '1 row has no coordinates.' : `${count} rows have no coordinates.`;
}

/**
 * "Your Lat and Lon columns place each row. Choose the map to draw them on.", then how many rows
 * have no coordinates when `missing` is more than none.
 */
export function CoordinatesIntro({
  coordinates,
  missing,
}: {
  coordinates: Coordinates;
  missing: number;
}): JSX.Element {
  return (
    <p>
      Your <Strong column={coordinates.latitude} /> and <Strong column={coordinates.longitude} />{' '}
      columns place each row. Choose the map to draw them on.
      {missing > 0 && ` ${missingCoordinates(missing)}`}
    </p>
  );
}
