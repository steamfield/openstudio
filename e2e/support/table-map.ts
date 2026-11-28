import type { Locator, Page } from '@playwright/test';
import { inspector } from './shell';
import { goToTab } from './steps';

/** Opens the table column section for `column` (its label) and returns the section. */
export async function columnSection(page: Page, column: string): Promise<Locator> {
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  const name = `${column} Column`;
  const head = panel.getByRole('heading').getByRole('button', { name, exact: true });
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
  const section = panel.getByRole('group', { name, exact: true });
  await section.waitFor();
  return section;
}

/** The map's join report: its row and shape counts and the key warnings. */
export function joinReport(page: Page): Locator {
  return inspector(page).getByRole('region', { name: 'Join report', exact: true });
}
