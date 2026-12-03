/** Parses color values and series references for Refine operations. */
import { readRef, readString } from './define';
import { OperationInputError } from './types';

/**
 * A three- or six-digit hex color in lowercase six-digit form, or undefined when `color` is not one.
 * @throws Never.
 */
export function normalizedHex(color: string): string | undefined {
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return undefined;
  return (
    color.length === 4 ? `#${[...color.slice(1)].map((digit) => digit + digit).join('')}` : color
  ).toLowerCase();
}

/** Reads and normalizes a three- or six-digit hex color. @throws OperationInputError When color is absent or not hex. */
export function hexColor(input: unknown): string {
  const color = normalizedHex(readString(input, 'color'));
  if (color === undefined)
    throw new OperationInputError(
      '“color” must be a hex color: # followed by three or six hex digits.',
    );
  return color;
}

/** Reads a series reference and its requested color. @throws OperationInputError When the reference or color is invalid. */
export function seriesColorInput(input: unknown) {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'series')
    throw new OperationInputError('“ref” must name a series, such as “series:Acme”.');
  return { ref, color: hexColor(input) };
}
