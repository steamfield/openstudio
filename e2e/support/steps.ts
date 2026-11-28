import { expect, type Locator, type Page } from '@playwright/test';
import { escapeRegExp, type TabName } from './fixtures';
import { revealStepContent, setSheet } from './sheet';
import { goToStep } from './shell';

/**
 * What every step shares: the Visualize tabs, the inspector sections, and the
 * Back and Proceed footer. Each helper here expands the bottom sheet below `lg`
 * before it touches the step's content. Step-specific helpers live in data.ts,
 * chart-type.ts, refine.ts, table-map.ts, annotate.ts, publish.ts and canvas.ts.
 */

function tabList(page: Page): Locator {
  return page.getByRole('tablist', { name: 'Visualize', exact: true });
}

/** Selects `tab` in tablist "Visualize", going to the Visualize step and expanding the sheet first if needed. */
export async function goToTab(page: Page, tab: TabName): Promise<void> {
  await goToStep(page, 'Visualize');
  await setSheet(page, true);
  const target = tabList(page).getByRole('tab', { name: tab, exact: true });
  await target.click();
  await expect(target).toHaveAttribute('aria-selected', 'true');
}

/** The selected tab of tablist "Visualize", expanding the sheet to read it. */
export async function currentTab(page: Page): Promise<TabName> {
  await setSheet(page, true);
  const selected = tabList(page).getByRole('tab', { selected: true });
  return (await selected.innerText()) as TabName;
}

// A Section head is a button inside a heading, named by its title and then its meta.
function sectionHeads(scope: Locator): Locator {
  return scope.getByRole('heading').getByRole('button');
}

/**
 * Opens the section titled `title` inside `scope`; does nothing when it is open.
 * Presses the Section head whose name starts with `title` while its
 * `aria-expanded` is false, or, for an interim legacy panel, the `summary`.
 */
export async function openSection(scope: Locator, title: string): Promise<void> {
  await revealStepContent(scope.page());
  const head = sectionHeads(scope).filter({ hasText: new RegExp(`^${escapeRegExp(title)}`) });
  if ((await head.count()) > 0) {
    const first = head.first();
    if ((await first.getAttribute('aria-expanded')) === 'false') await first.click();
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    return;
  }
  const summary = scope.locator('summary', { hasText: title }).first();
  const details = summary.locator('xpath=..');
  if (await details.evaluate((element) => (element as HTMLDetailsElement).open)) return;
  await summary.click();
  await expect(details).toHaveJSProperty('open', true);
}

/** The titles of the sections inside `scope`, in order, without their meta. */
export async function sectionTitles(scope: Locator): Promise<string[]> {
  return sectionHeads(scope).evaluateAll((heads) =>
    heads.map((head) =>
      Array.from(head.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? '')
        .join('')
        .trim(),
    ),
  );
}

/** The step footer's "Proceed". */
export function proceedButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Proceed', exact: true });
}

/** The step footer's "Back". */
export function backButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Back', exact: true });
}

async function pressAndWaitForHash(page: Page, button: Locator): Promise<void> {
  await revealStepContent(page);
  const before = await page.evaluate(() => location.hash);
  await button.click();
  await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(before);
}

/** Presses "Proceed" and waits for the route to change. */
export async function proceed(page: Page): Promise<void> {
  await pressAndWaitForHash(page, proceedButton(page));
}

/** Presses "Back" and waits for the route to change. */
export async function back(page: Page): Promise<void> {
  await pressAndWaitForHash(page, backButton(page));
}
