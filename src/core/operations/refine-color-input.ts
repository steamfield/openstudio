/** Parses color values and series references for Refine operations. */
import { readRef, readString } from './define';
import { OperationInputError } from './types';

/** Reads and normalizes a three- or six-digit hex color. @throws OperationInputError When color is absent or not hex. */
export function hexColor(input: unknown): string {
  const color = readString(input, 'color');
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color))
    throw new OperationInputError(
      '“color” must be a hex color: # followed by three or six hex digits.',
    );
  return (
    color.length === 4 ? `#${[...color.slice(1)].map((digit) => digit + digit).join('')}` : color
  ).toLowerCase();
}

/** Reads a series reference and its requested color. @throws OperationInputError When the reference or color is invalid. */
export function seriesColorInput(input: unknown) {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'series')
    throw new OperationInputError('“ref” must name a series, such as “series:Acme”.');
  return { ref, color: hexColor(input) };
}
