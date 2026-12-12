import { expect } from 'vitest';
import { page } from 'vitest/browser';
import type { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** Waits until the named table's body rows read as `expected`, cell text by accessible role. */
export async function rows(studio: Studio, table: string, expected: string[][]) {
  await expect
    .poll(() =>
      studio
        .getByRole('table', { name: table, exact: true })
        .getByRole('row')
        .elements()
        .slice(1)
        .map((row) =>
          page
            .elementLocator(row)
            .getByRole('cell')
            .elements()
            .map((cell) => cell.textContent),
        ),
    )
    .toEqual(expected);
}
