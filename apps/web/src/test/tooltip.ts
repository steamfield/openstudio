import { expect } from 'vitest';
import type { renderStudio } from './studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** Sets pointer modality away from the enabled trigger, then hovers it once. */
export async function expectTooltip(
  studio: Studio,
  trigger: ReturnType<Studio['getByRole']>,
  name: RegExp,
) {
  await expect.element(trigger).toBeEnabled();
  // A pointer move at another position switches React Aria from keyboard to pointer modality.
  await studio.getByRole('banner').hover();
  await trigger.hover();
  await expect.element(studio.getByRole('tooltip').filter({ hasText: name })).toBeVisible();
}
