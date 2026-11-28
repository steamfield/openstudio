import { expect } from 'vitest';
import type { Locator } from 'vitest/browser';
import { renderStudio } from '../test/studio';

/** Opens the specimen route and returns a component's named region. */
export async function renderSpecimen(name: string, viewport?: { width: number; height: number }) {
  const studio = await renderStudio({ hash: '#/specimen', viewport });
  await expect.element(studio.getByRole('heading', { name: 'Primitives', level: 1 })).toBeVisible();
  return { studio, block: studio.getByRole('region', { name, exact: true }) };
}

/** Locates the specimen's visible readout for a control. */
export function echo(block: Locator, name: string) {
  return block.getByRole('status', { name: `${name} value`, exact: true });
}
