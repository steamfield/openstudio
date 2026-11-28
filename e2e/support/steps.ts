import { expect, type Locator, type Page } from '@playwright/test';
import type { TabName } from './fixtures';
import { setSheet } from './sheet';
import { goToStep } from './shell';

/**
 * What every step shares: the Visualize tabs. Each helper here expands the bottom sheet below `lg`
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
