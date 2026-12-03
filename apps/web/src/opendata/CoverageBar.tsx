/** The years a dataset covers, drawn on a shared axis. */

/** Props for {@link CoverageBar}. */
export interface CoverageBarProps {
  years: [number, number];
  from: number;
  to: number;
}

/** Draws a clamped coverage interval. */
export function CoverageBar({ years, from, to }: CoverageBarProps) {
  const span = Math.max(1, to - from);
  const clamp = (year: number) => Math.max(from, Math.min(to, year));
  const start = clamp(Math.min(...years));
  const end = clamp(Math.max(...years));
  return (
    <svg
      role="img"
      aria-label={`Covers ${years[0]} to ${years[1]}`}
      viewBox="0 0 100 6"
      className="h-2 w-32"
    >
      <rect x="0" y="2" width="100" height="2" className="fill-line" />
      <rect
        x={((start - from) / span) * 100}
        y="0"
        width={((end - start) / span) * 100}
        height="6"
        className="fill-brand-bar"
      />
    </svg>
  );
}
