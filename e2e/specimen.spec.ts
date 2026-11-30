import { expect, type Locator, type Page, test } from '@playwright/test';

/** One component's block on the specimen page. */
function region(page: Page, name: string) {
  return page.getByRole('region', { name, exact: true });
}

/** Runs the 320px overflow check on desktop Chromium. */
function desktopOnly() {
  test.skip(test.info().project.name !== 'studio-desktop', 'Runs on studio-desktop');
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/specimen');
  await expect(page.getByRole('heading', { name: 'Primitives', level: 1 })).toBeVisible();
});

test('Select: a tap chooses an option on a touch device', async ({ page }, info) => {
  test.skip(!['studio-phone', 'studio-webkit'].includes(info.project.name), 'Runs on phone and WebKit');

  const block = region(page, 'Select');
  const trigger = block.getByRole('button', { name: /Measure/ });
  const listbox = page.getByRole('listbox');
  await expect(trigger).toHaveText('Choose a field');
  await trigger.tap();
  await expect(listbox).toBeVisible();
  await expect(listbox.getByRole('option', { name: /Custom order/ })).toBeDisabled();
  await listbox.getByRole('option', { name: /^Rate/ }).tap();
  await expect(listbox).toBeHidden();
  await expect(trigger).toHaveText('Rate');
  await expect(block.getByRole('status', { name: 'Measure value', exact: true })).toHaveText('rate');
});

test('Page: at 320px wide the specimen has no horizontal overflow', async ({ page }) => {
  desktopOnly();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('./#/specimen');
  await expect(page.getByRole('heading', { name: 'Primitives', level: 1 })).toBeVisible();
  await expect(region(page, 'CodeBlock').getByRole('button', { name: 'Copy' })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test('Page: on studio-phone every press target is at least 44px tall', async ({ page }, info) => {
  test.skip(info.project.name !== 'studio-phone', 'Runs on studio-phone');
  await expect(region(page, 'CodeBlock').getByRole('button', { name: 'Copy' })).toBeVisible();
  const targets: { name: string; target: Locator }[] = [];
  for (const role of ['button', 'link', 'textbox', 'combobox', 'tab'] as const)
    for (const control of await page.getByRole(role).filter({ visible: true }).all()) {
      // A control inside React Aria's VisuallyHidden (DropZone's keyboard button) is clipped
      // to nothing, so no pointer can press it; the element around it takes the press.
      const clipped = await control.evaluate((el) => {
        for (let node: Element | null = el; node; node = node.parentElement)
          if (getComputedStyle(node).clipPath === 'inset(50%)') return true;
        return false;
      });
      if (clipped) continue;
      targets.push({ name: `${role} ${await control.getAttribute('aria-label')}`, target: control });
    }
  // A checkbox, switch or radio is pressed through the label row that wraps its box.
  for (const role of ['checkbox', 'switch', 'radio'] as const)
    for (const control of await page.getByRole(role).all())
      targets.push({
        name: `${role} ${await control.evaluate((el) => el.closest('label')?.textContent)}`,
        target: control.locator('xpath=ancestor::label[1]'),
      });
  expect(targets.length).toBeGreaterThan(20);

  const short: string[] = [];
  for (const { name, target } of targets) {
    const box = await target.boundingBox();
    if (!box || box.height < 44) short.push(`${name}: ${box?.height ?? 'no box'}`);
  }
  expect(short).toEqual([]);
});

test('Tile grid: the built specimen fits the layout boundary on desktop and phone', async ({ page }) => {
  const block = region(page, 'Tile grid');
  const groups = [
    ['Bars', ['Bar', 'Stacked bar', 'Grouped bar', 'Split bars', 'Lollipop', 'Dot plot', 'Range plot']],
    ['Columns', ['Column', 'Stacked column', 'Grouped column']],
    ['Lines and areas', ['Line', 'Area', 'Stacked area']],
    ['Parts of a whole', ['Pie', 'Donut', 'Election donut']],
    ['Distribution', ['Histogram']],
    ['Correlation', ['Scatter']],
    ['Tables and maps', ['Table']],
  ] as const;
  await expect(block).toBeVisible();
  await expect(block.getByRole('grid')).toHaveCount(groups.length);
  for (const [name, tiles] of groups) {
    const grid = block.getByRole('grid', { name, exact: true });
    await expect(grid.getByRole('row')).toHaveCount(tiles.length);
    for (const tile of tiles) await expect(grid.getByRole('row', { name: tile, exact: true })).toBeVisible();
  }
  await expect(block.getByRole('row', { name: 'Scatter', exact: true })).toHaveAccessibleDescription('Needs two numeric columns');
  expect(await block.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 320, height: 740 });
  for (const [name, tiles] of groups) {
    const grid = block.getByRole('grid', { name, exact: true });
    await expect(grid.getByRole('row')).toHaveCount(tiles.length);
    for (const tile of tiles) await expect(grid.getByRole('row', { name: tile, exact: true })).toBeVisible();
  }
  expect(await block.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
