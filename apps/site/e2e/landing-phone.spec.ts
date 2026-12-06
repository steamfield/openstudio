/** Built landing demos with real scrolling and the real stage observer. */
import { expect, type Locator } from '@playwright/test';
import { titleTurn } from '../src/landing/agents';
import { NOTE_TEXT } from '../src/landing/annotate';
import { landingCopy } from '../src/landing/copy';
import { DATA_TITLE } from '../src/landing/data';
import { DESK_TITLE } from '../src/landing/desk';
import { REFINE_TITLE } from '../src/landing/refine';
import { sidewaysOverflow } from './layout';
import { test } from './test';

/** Scrolls the chart into view and checks the docked run through its end. */
async function expectDockedRun(section: Locator, caption: string) {
  const chart = section.getByRole('img', { name: /chart showing/i }).first();
  await chart.evaluate((element) =>
    window.scrollTo({
      top: window.scrollY + element.getBoundingClientRect().top - 400,
      behavior: 'instant',
    }),
  );
  const bar = section.getByRole('group', { name: 'Demo controls' });
  await expect(bar).toBeVisible();
  await chart.evaluate((element) =>
    window.scrollTo({
      top: window.scrollY + element.getBoundingClientRect().top - 400,
      behavior: 'instant',
    }),
  );
  await expect(bar.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await expect(bar.getByText(caption, { exact: true })).toBeVisible({ timeout: 30_000 });
  const chartBox = await chart.boundingBox();
  const barBox = await bar.boundingBox();
  expect(chartBox?.y).toBeGreaterThanOrEqual(0);
  expect(chartBox?.y).toBeLessThan(812);
  expect(barBox && Math.abs(barBox.y + barBox.height - 812)).toBeLessThanOrEqual(1);
  await expect(bar.getByRole('button', { name: 'Replay demo' })).toBeVisible({ timeout: 90_000 });
}

test.describe('phone landing demos', () => {
  test.skip(({ isMobile }) => !isMobile, 'the built page at phone widths');
  test.setTimeout(120_000);
  test.use({ viewport: { width: 375, height: 812 }, reducedMotion: 'no-preference' });

  // Boundary: the built, hydrated page with real scrolling and the real stage observer.
  test('the hero starts as its chart enters and docks its caption until Replay', async ({
    page,
  }) => {
    await page.goto('/');
    await expectDockedRun(
      page.getByRole('region', { name: landingCopy.headline }),
      'Grouped column',
    );
  });

  // Boundary: the built, hydrated page with real scrolling and the real stage observer.
  test('refine starts as its chart enters and docks its caption until Replay', async ({ page }) => {
    await page.goto('/');
    await expectDockedRun(
      page.getByRole('region', { name: landingCopy.headings.refine }),
      'Select the title',
    );
  });

  for (const width of [360, 390]) {
    // Boundary: the built, hydrated page with real scrolling and the real stage observer.
    test(`the hero does not scroll sideways mid-run at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await page.goto('/');
      const hero = page.getByRole('region', { name: landingCopy.headline });
      await hero
        .getByRole('img', { name: /chart showing/i })
        .first()
        .evaluate((element) =>
          window.scrollTo({
            top: window.scrollY + element.getBoundingClientRect().top - 400,
            behavior: 'instant',
          }),
        );
      await expect(hero.getByRole('group', { name: 'Demo controls' })).toBeVisible();
      await hero
        .getByRole('img', { name: /chart showing/i })
        .first()
        .evaluate((element) =>
          window.scrollTo({
            top: window.scrollY + element.getBoundingClientRect().top - 400,
            behavior: 'instant',
          }),
        );
      await expect(
        hero
          .getByRole('group', { name: 'Demo controls' })
          .getByText('Grouped column', { exact: true }),
      ).toBeVisible({ timeout: 30_000 });
      const overflow = await sidewaysOverflow(page);
      expect(overflow.scroll).toBeLessThanOrEqual(0);
      expect(overflow.past).toBeLessThanOrEqual(0);
    });
  }

  // Boundary: the built, hydrated page with real scrolling and the real stage observer.
  test('reduced motion leaves each demo in its end state without a playbar', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const hero = page.getByRole('region', { name: landingCopy.headline });
    await expect(hero.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
    await expect(
      page
        .getByRole('region', { name: landingCopy.headings.refine })
        .getByRole('img', { name: new RegExp(REFINE_TITLE) }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: landingCopy.headings.data })
        .getByRole('textbox', { name: 'Title', exact: true }),
    ).toHaveValue(DATA_TITLE);
    await expect(
      page
        .getByRole('region', { name: landingCopy.headings.annotate })
        .getByRole('textbox', { name: 'Text' }),
    ).toHaveValue(NOTE_TEXT);
    await page.getByRole('heading', { name: landingCopy.headings.tables }).scrollIntoViewIfNeeded();
    await expect(
      page
        .getByRole('region', { name: landingCopy.headings.tables })
        .getByRole('searchbox', { name: 'Search table' }),
    ).toHaveValue('');
    await expect(
      page.getByRole('region', { name: landingCopy.headings.tables }).getByRole('row'),
    ).toHaveText([
      'SourceKind20152024Change',
      'OilFossil33.931.5−2.4',
      'CoalFossil28.926.2−2.7',
      'GasFossil23.023.6+0.6',
      'RenewablesLow-carbon10.014.8+4.8',
      'NuclearLow-carbon4.33.9−0.4',
    ]);
    await page.getByRole('heading', { name: landingCopy.headings.agents }).scrollIntoViewIfNeeded();
    await expect(
      page.getByRole('region', { name: landingCopy.headings.agents }).getByText(titleTurn.reply),
    ).toBeVisible();
    await page
      .getByRole('heading', { name: landingCopy.headings.publish })
      .scrollIntoViewIfNeeded();
    await expect(
      page
        .getByRole('region', { name: landingCopy.headings.publish })
        .getByRole('radio', { name: 'Phone' }),
    ).toBeChecked();
    for (const name of [landingCopy.headline, ...Object.values(landingCopy.headings)]) {
      await expect(
        page.getByRole('region', { name }).getByRole('group', { name: 'Demo controls' }),
      ).toHaveCount(0);
    }
  });
});

// Boundary: the built, hydrated page with real scrolling and the real stage observer.
test('the fine pointer keeps the hero control in its inspector without playbars', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'the 1280px fine-pointer layout');
  await page.goto('/');
  const hero = page.getByRole('region', { name: landingCopy.headline });
  await hero
    .getByRole('img', { name: /chart showing/i })
    .first()
    .evaluate((element) =>
      window.scrollTo({
        top: window.scrollY + element.getBoundingClientRect().top - 400,
        behavior: 'instant',
      }),
    );
  const control = hero.getByRole('button', { name: 'Pause demo' });
  await expect(control).toBeVisible();
  const tabs = await hero.getByRole('tablist', { name: 'Inspector' }).boundingBox();
  const button = await control.boundingBox();
  expect(
    button && tabs && button.x >= tabs.x && button.x + button.width <= tabs.x + tabs.width,
  ).toBe(true);
  for (const name of [
    landingCopy.headings.data,
    landingCopy.headings.refine,
    landingCopy.headings.annotate,
    landingCopy.headings.tables,
    landingCopy.headings.publish,
  ]) {
    await page.getByRole('heading', { name }).scrollIntoViewIfNeeded();
    await expect(
      page
        .getByRole('region', { name })
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ }),
    ).toBeVisible();
    await expect(page.getByRole('group', { name: 'Demo controls' })).toHaveCount(0);
  }
});
