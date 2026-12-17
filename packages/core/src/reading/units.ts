/** Display formats for units that every non-empty cell in an imported column shared. */

import { isCurrency } from './numbers';
import type { ColumnFormat } from './types';

/**
 * The literal percent suffix keeps the 0–100 scale. OpenChart's currency formatter keeps
 * dollars on compact ticks. It only knows dollars, so retain other units as literal suffixes.
 * A reading with two affixes, an unknown unit or no numeric format has no default.
 */
export function unitFormat(reading: ColumnFormat | undefined): string | undefined {
  if (reading?.type !== 'number') return;
  const prefix = reading.number.prefix.trim();
  const suffix = reading.number.suffix.trim();
  if (prefix && suffix) return;
  if (suffix === '%') return '.1f%';
  const unit = prefix || suffix;
  if (unit === '$') return 'currency';
  if (isCurrency(unit)) return `,.6~f ${unit}`;
}
