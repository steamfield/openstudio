/** Shows a share of a known whole using React Aria's accessible meter. */
import { Meter as AriaMeter } from 'react-aria-components';
import './accounts.css';

/** Values and accessible wording for a meter paired with visible numbers. */
export interface MeterProps {
  label: string;
  value: number;
  max?: number;
  valueText?: string;
}

/** Renders the bounded share as an ink fill on canvas. */
export function Meter({ label, value, max = 100, valueText }: MeterProps) {
  return (
    <AriaMeter aria-label={label} value={value} maxValue={max} valueLabel={valueText}>
      {({ percentage }) => (
        <div className="mk-meter">
          <div className="h-full bg-ink" style={{ width: `${percentage}%` }} />
        </div>
      )}
    </AriaMeter>
  );
}
