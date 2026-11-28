import { expect, type Page, test } from '@playwright/test';
import {
  chosen,
  downloadOf,
  failStorageWrites,
  seedDraft,
  type StepName,
  type TabName,
  textOf,
  throttle,
} from './support/fixtures';
import {
  documentMenuTrigger,
  documentNameField,
  openDocumentMenu,
  openImportFromMenu,
  openJsonDocument,
  pressDocumentMenuTrigger,
  renameDocument,
} from './support/documentMenu';
import { inspector } from './support/sheet';
import {
  currentStep,
  dismissNotice,
  goToStep,
  notice,
  openEditor,
  paper,
  previewThrough,
  recordSaveStates,
  saveState,
  setChartEditing,
  setPreviewWidth,
  stepLink,
} from './support/shell';
import { checks, failedCheckCount } from './support/publish';
import { currentTab, goToTab } from './support/steps';

const TITLE = 'Amazon pulls away from its peers';
const TABS: [string, TabName][] = [
  ['chart-type', 'Chart type'],
  ['refine', 'Refine'],
  ['annotate', 'Annotate'],
  ['layout', 'Layout'],
];

/** Skips the test outside `projects`. */
function only(...projects: string[]) {
  test.skip(!projects.includes(test.info().project.name), `Runs on ${projects.join(', ')}`);
}

async function expectPlace(page: Page, step: StepName, tab?: TabName) {
  await expect.poll(() => currentStep(page)).toBe(step);
  if (tab) await expect.poll(() => currentTab(page)).toBe(tab);
}

/** The failed-check count the Publish link's name carries, 0 when it names none. */
async function linkedCheckCount(page: Page): Promise<number> {
  const link = stepLink(page, 'Publish');
  const name = (await link.getAttribute('aria-label')) ?? (await link.innerText());
  return Number(/(\d+) checks?$/.exec(name)?.[1] ?? 0);
}

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
});

test('shell: an empty or unknown hash opens Visualize on Refine', async ({ page }) => {
  only('studio-desktop');
  for (const hash of ['', '#/', '#/nope', '#/visualize/nope']) {
    await openEditor(page, hash);
    await expect(stepLink(page, 'Visualize')).toHaveAttribute('aria-current', 'step');
    await expectPlace(page, 'Visualize', 'Refine');
  }
});

test('shell: each deep link opens its step and tab', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page, '#/data');
  await expect(page.getByRole('region', { name: 'Data', exact: true })).toBeVisible();
  await expect(inspector(page)).toHaveCount(0);
  for (const [slug, tab] of TABS) {
    await openEditor(page, `#/visualize/${slug}`);
    await expectPlace(page, 'Visualize', tab);
  }
  await openEditor(page, '#/publish');
  await expect(checks(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Checks' })).toBeVisible();
  expect(await chosen(page, 'Export format')).toBe('SVG');
});

test('shell: steps and tabs write the hash', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await stepLink(page, 'Data').click();
  await expect(page).toHaveURL(/#\/data$/);
  await goToTab(page, 'Annotate');
  await expect(page).toHaveURL(/#\/visualize\/annotate$/);
});

test('shell: reload keeps the step and tab', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await goToTab(page, 'Annotate');
  await page.reload();
  await expectPlace(page, 'Visualize', 'Annotate');
  await goToStep(page, 'Publish');
  await page.reload();
  await expectPlace(page, 'Publish');
});

test('shell: back and forward walk steps and tabs', async ({ page }) => {
  only('studio-desktop', 'studio-webkit');
  await openEditor(page);
  await expectPlace(page, 'Visualize', 'Refine');
  await goToTab(page, 'Annotate');
  await goToStep(page, 'Data');
  await goToStep(page, 'Publish');
  await page.goBack();
  await expectPlace(page, 'Data');
  await page.goBack();
  await expectPlace(page, 'Visualize', 'Annotate');
  await page.goBack();
  await expectPlace(page, 'Visualize', 'Refine');
  await page.goForward();
  await expectPlace(page, 'Visualize', 'Annotate');
});

test('shell: Visualize returns to the last tab', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await goToTab(page, 'Layout');
  await goToStep(page, 'Data');
  await stepLink(page, 'Visualize').click();
  await expectPlace(page, 'Visualize', 'Layout');
});

test('shell: the chart stays mounted across steps', async ({ page }) => {
  only('studio-desktop', 'studio-webkit');
  await openEditor(page);
  const chart = paper(page).locator('svg.oc-chart');
  await chart.evaluate((element) => {
    (window as unknown as { taggedChart: Element }).taggedChart = element;
  });
  for (const step of ['Data', 'Publish', 'Visualize'] as const) await goToStep(page, step);
  expect(
    await page.evaluate(
      () => (window as unknown as { taggedChart: Element }).taggedChart.isConnected,
    ),
  ).toBe(true);
  expect(
    await chart.evaluate(
      (element) => element === (window as unknown as { taggedChart: Element }).taggedChart,
    ),
  ).toBe(true);
});

test('shell: the document menu renames the chart and undo restores it', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await expect(documentMenuTrigger(page)).toHaveAccessibleName(`${TITLE}, document menu`);
  await renameDocument(page, 'Revenue leaders');
  await expect(documentMenuTrigger(page)).toHaveAccessibleName('Revenue leaders, document menu');
  await expect(paper(page)).toContainText('Revenue leaders');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(documentMenuTrigger(page)).toHaveAccessibleName(`${TITLE}, document menu`);
  await expect(paper(page)).toContainText(TITLE);
});

test('shell: the document menu downloads the project and opens JSON and import', async ({
  page,
}) => {
  only('studio-desktop');
  await openEditor(page);
  const menu = await openDocumentMenu(page);
  const download = await downloadOf(page, () =>
    menu.getByRole('button', { name: 'Download project', exact: true }).click(),
  );
  expect(download.suggestedFilename()).toBe('openchart.studio.json');
  expect(JSON.parse(await textOf(download)).spec.chrome.title).toBe(TITLE);
  const json = await openJsonDocument(page);
  await expect(json).toHaveAccessibleName('Portable JSON document');
  await page.keyboard.press('Escape');
  await expect(json).toBeHidden();
  const importDialog = await openImportFromMenu(page);
  await expect(importDialog).toHaveAccessibleName('Start with your data');
});

test('shell: the document menu closes on Escape and returns focus to its trigger', async ({
  page,
}) => {
  only('studio-desktop');
  await openEditor(page);
  const menu = await openDocumentMenu(page);
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(documentMenuTrigger(page)).toBeFocused();
});

test('shell: the document menu commits a typed name on every close but Escape', async ({
  page,
}) => {
  only('studio-desktop');
  await openEditor(page);
  const trigger = documentMenuTrigger(page);
  const typeName = async (name: string) => {
    const menu = await openDocumentMenu(page);
    await documentNameField(menu).fill(name);
    return menu;
  };

  let menu = await typeName('Discarded in the field');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAccessibleName(`${TITLE}, document menu`);

  menu = await typeName('Discarded after Tab');
  await page.keyboard.press('Tab');
  await expect(documentNameField(menu)).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAccessibleName(`${TITLE}, document menu`);

  menu = await typeName('Committed by the trigger');
  await pressDocumentMenuTrigger(page);
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAccessibleName('Committed by the trigger, document menu');

  menu = await typeName('Committed by an outside press');
  await page.mouse.click(4, page.viewportSize()!.height - 4);
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAccessibleName('Committed by an outside press, document menu');

  menu = await typeName('Committed by an action');
  await menu.getByRole('button', { name: 'View JSON', exact: true }).click();
  const json = page.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  await expect(json).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(json).toBeHidden();
  await expect(trigger).toHaveAccessibleName('Committed by an action, document menu');
});

test('shell: save state goes from Draft to Saving to Saved', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await expect(saveState(page)).toHaveText('Draft');
  const states = await recordSaveStates(page);
  await renameDocument(page, 'Saved title');
  await expect(saveState(page)).toHaveText('Saved');
  const log = await states();
  expect(log).toContain('Saving');
  expect(log.indexOf('Saving')).toBeLessThan(log.lastIndexOf('Saved'));
  await page.reload();
  await expect(saveState(page)).toHaveText('Saved');
});

test('shell: a failed save shows Not saved and offers the project download', async ({ page }) => {
  only('studio-desktop');
  await failStorageWrites(page, 'openchart.studio.draft.v1');
  await openEditor(page);
  await renameDocument(page, 'Unsaved title');
  await expect(saveState(page)).toHaveText('Not saved');
  await expect(saveState(page)).toHaveRole('status');
  await expect(notice(page)).toContainText(
    'This browser could not save the draft. Download the Studio project to keep your source data and preparation.',
  );
  const download = await downloadOf(page, () =>
    notice(page).getByRole('button', { name: 'Download project', exact: true }).click(),
  );
  expect(download.suggestedFilename()).toBe('openchart.studio.json');
});

test('shell: blocked autosave shows Not saved', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await seedDraft(page, '  { unreadable original draft\n');
  await failStorageWrites(page, 'openchart.studio.draft.v1.recovery.');
  await page.reload();
  await expect(saveState(page)).toHaveText('Not saved');
});

test('shell: the Publish step counts failed checks', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await expect(stepLink(page, 'Publish')).toHaveAccessibleName(/^Publish(, \d+ checks?)?$/);
  for (const width of [1280, 320]) {
    await setPreviewWidth(page, width);
    await expect
      .poll(async () => (await linkedCheckCount(page)) === (await failedCheckCount(page)))
      .toBe(true);
  }
});

test('shell: notices show on every step', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await seedDraft(page, '{ malformed draft');
  await page.reload();
  await goToStep(page, 'Data');
  await expect(notice(page)).toContainText('The saved draft could not be opened.');
  await goToTab(page, 'Refine');
  await expect(notice(page)).toContainText('The saved draft could not be opened.');
  await goToStep(page, 'Publish');
  await expect(notice(page)).toContainText('The saved draft could not be opened.');
  await dismissNotice(page);
  await expect(notice(page)).toHaveCount(0);
});

test('shell: Cmd/Ctrl+Z undoes outside text fields only', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await renameDocument(page, 'Keyboard title');
  await expect(documentMenuTrigger(page)).toHaveAccessibleName('Keyboard title, document menu');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('ControlOrMeta+z');
  await expect(documentMenuTrigger(page)).toHaveAccessibleName(`${TITLE}, document menu`);
  await page.keyboard.press('Shift+ControlOrMeta+z');
  await expect(documentMenuTrigger(page)).toHaveAccessibleName('Keyboard title, document menu');
  await goToTab(page, 'Annotate');
  await inspector(page).getByRole('textbox', { name: 'Title', exact: true }).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(documentMenuTrigger(page)).toHaveAccessibleName('Keyboard title, document menu');
  const json = await openJsonDocument(page);
  await json.getByRole('button', { name: 'Download JSON', exact: true }).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('Escape');
  await expect(json).toBeHidden();
  await expect(documentMenuTrigger(page)).toHaveAccessibleName('Keyboard title, document menu');
});

test('shell: width presets and the pixel field set the paper width', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  const width = () => paper(page).evaluate((element) => element.getBoundingClientRect().width);
  await setPreviewWidth(page, 320);
  await expect.poll(width).toBeLessThanOrEqual(320);
  await setPreviewWidth(page, 500);
  const presets = page.getByRole('radiogroup', { name: 'Preview width', exact: true });
  await expect(presets.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect.poll(width).toBeLessThanOrEqual(500);
  await expect.poll(width).toBeGreaterThan(320);
});

test('shell: Preview through filters the chart and editing clears it', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await previewThrough(page, '2021');
  await expect(paper(page)).toContainText('Preview through 2021');
  await setChartEditing(page, true);
  await expect(paper(page)).not.toContainText('Preview through');
  await expect(page.getByRole('button', { name: /Preview through year$/ })).toContainText('2024');
});

test('shell: every step fits without horizontal overflow', async ({ page }) => {
  only('studio-narrow', 'studio-phone');
  await openEditor(page);
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const steps = page.getByRole('navigation', { name: 'Steps' });
  const tabs = page.getByRole('tablist', { name: 'Visualize' });
  await goToStep(page, 'Data');
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await expect(steps).toBeVisible();
  for (const [, tab] of TABS) {
    await goToTab(page, tab);
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    await expect(steps).toBeVisible();
    await expect(tabs).toBeVisible();
  }
  await goToStep(page, 'Publish');
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await expect(steps).toBeVisible();
});

test('shell: the prototype chrome is gone', async ({ page }) => {
  only('studio-desktop');
  await openEditor(page);
  await expect(page.getByRole('button', { name: 'Patterns', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Suggest' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Review' })).toHaveCount(0);
  const menu = await openDocumentMenu(page);
  await expect(menu.getByRole('button', { name: 'Download Studio project' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download Studio project' })).toHaveCount(0);
  for (const copy of [
    'Local editing. Download a project to keep your work.',
    'Every chart starts with evidence.',
    'LIVE PREVIEW',
  ])
    await expect(page.getByText(copy)).toHaveCount(0);
});
