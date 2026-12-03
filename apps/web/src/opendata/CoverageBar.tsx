/** The years a dataset covers, drawn on an axis shared by every result. */

/** Props for {@link CoverageBar}. */
export interface CoverageBarProps {
  /** First and last covered years. */
  years: [number, number];
  /** The shared axis's first and last years. */
  from: number;
  to: number;
}

/** Scaffold: built in phase 4 lane b. */
export function CoverageBar({ years }: CoverageBarProps) {
  return <span>{`Covers ${years[0]} to ${years[1]}`}</span>;
}
