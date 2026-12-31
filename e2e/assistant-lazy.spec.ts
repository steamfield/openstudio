/** Checks built chunk loading, retry, tab-local state and the assistant's docking boundary. */

import { expect, test } from '@playwright/test';
import { openEditor } from './support/shell';

const PANEL_CHUNK = /\/assets\/AssistantPanel-[^/]+\.js$/;
const ASSISTANT_CHUNK =
  /\/assets\/(?:AssistantPanel|assistant|vault|loop|openai|anthropic|gemini|genai)[^/]*\.js$/i;
const VAULT_CODE = /KeyStorageError|This browser can’t remember keys here/;
const SDK_CODE = /dangerouslyAllowBrowser/;
// The `-request` chunks only shape request bodies and hold no SDK; SDK_CODE checks every body.
const SDK_CHUNK = /\/assets\/(?:openai-chat|anthropic-messages|gemini)-(?!request-)[^/]+\.js$/;

test('chart load defers the panel chunk and opening it does not fetch an SDK', async ({
  page,
  context,
}) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') requested.push(request.url());
  });
  const scripts: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script')
      scripts.push(response.text());
  });
  await openEditor(page);
  await expect(page.getByRole('button', { name: 'Assistant', exact: true })).toHaveAttribute(
    'aria-pressed', 'false',
  );
  await expect(page.getByRole('img', { name: /chart showing/ }).first()).toBeVisible();
  expect(
    (await Promise.all(scripts)).flatMap(
      (body) => body.match(VAULT_CODE) ?? [],
    ),
  ).toEqual([]);
  expect(requested.filter((url) => ASSISTANT_CHUNK.test(url))).toEqual([]);
  expect(
    (await Promise.all(scripts)).filter((body) => SDK_CODE.test(body)),
  ).toEqual([]);
  const release = Promise.withResolvers<void>();
  await page.route(PANEL_CHUNK, async (route) => {
    await release.promise;
    await route.continue();
  });
  const panel = page.getByRole('region', { name: 'Assistant', exact: true });
  const opening = panel.getByRole('status', { name: 'Opening assistant' });
  try {
    await page.getByRole('button', { name: 'Assistant', exact: true }).click();
    await expect(opening).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Assistant options' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Close the assistant' }).click();
    const toggle = page.getByRole('button', { name: 'Assistant', exact: true });
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
    await toggle.click();
    await expect(opening).toBeVisible();
  } finally {
    release.resolve();
  }
  await expect(opening).not.toBeAttached();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Assistant options' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Use an endpoint', exact: true })).toBeVisible();
  expect(requested.filter((url) => SDK_CHUNK.test(url))).toEqual([]);
  expect(requested.filter((url) => PANEL_CHUNK.test(url))).toEqual([
    expect.stringMatching(PANEL_CHUNK),
  ]);
  expect(
    (await Promise.all(scripts)).filter((body) => SDK_CODE.test(body)),
  ).toEqual([]);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByRole('button', { name: 'Assistant', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(other.getByRole('region', { name: 'Assistant', exact: true })).toHaveCount(0);
  await other.close();
  // Open is this tab's own state: another tab starts closed, and a reload here brings it back.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Assistant', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('region', { name: 'Assistant', exact: true })).toBeVisible();
});

test('Try again refetches a real failed panel chunk without reloading the chart', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('openstudio-preload-reloaded', String(Date.now()));
  });
  await page.route(PANEL_CHUNK, (route) => route.abort('failed'));
  await openEditor(page);
  const chartUrl = page.url();
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'This part of the editor did not load.' }),
  ).toHaveText(
    'This part of the editor did not load. Check your connection and try again.Try again',
  );
  await page.unroute(PANEL_CHUNK);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Assistant', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(chartUrl);
  await expect(page.getByRole('button', { name: 'Assistant', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

// 1200 is the narrowest frame that keeps the 560px desk beside two 320px panels.
for (const width of [1200, 1199]) {
  test(`at ${width} px the panel occupies its dock without overlapping the canvas`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openEditor(page);
    const canvas = page.getByRole('main', { name: 'Canvas' });
    await page.getByRole('button', { name: 'Assistant', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Assistant', exact: true });
    await expect(panel).toBeVisible();
    const dock = await panel.boundingBox();
    const after = await canvas.boundingBox();
    if (!dock || !after) throw new Error('The assistant or canvas is missing.');
    const inspector = page.getByRole('complementary', { name: 'Inspector' });
    // The panel's region sits inside its dock's 1px desk-facing rule.
    expect({ panelLeft: dock.x, panelWidth: dock.width, canvasLeft: after.x }).toEqual({
      panelLeft: 0,
      panelWidth: 319,
      canvasLeft: 320,
    });
    if (width === 1200) {
      await expect(inspector).toBeVisible();
      const controls = await inspector.boundingBox();
      expect(after.width).toBe(560);
      expect(controls).toEqual({ x: width - 320, y: after.y, width: 320, height: after.height });
    } else {
      await expect(inspector).toBeHidden();
      expect(after.width).toBe(width - 320);
    }
  });
}

test('panel sides and widths survive a reload', async ({ page }) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Assistant options', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move to the right', exact: true }).click();
  await page.getByRole('button', { name: 'Arrange panels', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move inspector to the left', exact: true }).click();
  const inspectorEdge = page.getByRole('separator', { name: 'Resize inspector' });
  await inspectorEdge.focus();
  await page.keyboard.press('ArrowRight');
  await expect(inspectorEdge).toHaveAttribute('aria-valuenow', '336');
  await page.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toBeHidden();

  await page.reload();
  await expect(page.getByRole('region', { name: 'Assistant', exact: true })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Inspector', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  const canvas = await page.getByRole('main', { name: 'Canvas' }).boundingBox();
  expect({ left: canvas?.x, width: canvas?.width }).toEqual({ left: 0, width: 960 });

  await page.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect(page.getByRole('separator', { name: 'Resize inspector' })).toHaveAttribute(
    'aria-valuenow',
    '336',
  );
  const inspector = await page.getByRole('complementary', { name: 'Inspector' }).boundingBox();
  expect({ left: inspector?.x, width: inspector?.width }).toEqual({ left: 0, width: 336 });
});

test('a reload reopens the assistant only while it was open on that chart', async ({ page }) => {
  await openEditor(page);
  const toggle = page.getByRole('button', { name: 'Assistant', exact: true });
  const panel = page.getByRole('region', { name: 'Assistant', exact: true });
  await toggle.click();
  await expect(panel).toBeVisible();
  await page.reload();
  await expect(panel).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await toggle.click();
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(panel).toBeHidden();

  // Leaving the chart closes the panel too, so a later reload does not bring it back.
  await toggle.click();
  await expect(panel).toBeVisible();
  await page.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect(toggle).toHaveCount(0);
  await page.goBack();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});
