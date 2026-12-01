import { expect } from 'vitest';
import { RENDERED_DOWNLOAD } from './document-menu';
import type { renderStudio } from './studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** Repeats hover if the first pointer move arrives before the trigger listens. */
export async function expectTooltip(
  studio: Studio,
  trigger: ReturnType<Studio['getByRole']>,
  name: RegExp,
) {
  const tooltip = studio.getByRole('tooltip').filter({ hasText: name });
  await expect
    .poll(async () => {
      await trigger.unhover();
      await trigger.hover();
      return tooltip.elements().some((element) => element.checkVisibility());
    }, RENDERED_DOWNLOAD)
    .toBe(true);
}
