/** A map's embed folder downloaded through Publish, for the specs that serve and read it. */
import { expect, type Page } from '@playwright/test';
import { folderOf } from './embed';
import { downloadOf } from './fixtures';
import { createStatesMap, STATE_RATES } from './maps';
import { goToStep } from './shell';

/**
 * Makes a US states choropleth from {@link STATE_RATES}, turns on Get the data in Publish, adds
 * the State column to the ones readers download (a map ships only the columns it draws from until
 * the author picks more), and downloads the embed, unzipping the actual browser download.
 */
export async function downloadedMapEmbed(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await createStatesMap(page, 'Rates by state', STATE_RATES, 'Texas: 4.20');
  await goToStep(page, 'Publish');
  const embed = page.getByRole('group', { name: 'Embed', exact: true });
  await embed.getByText('Get the data', { exact: true }).click();
  await expect(embed.getByRole('switch', { name: 'Get the data', exact: true })).toBeChecked();
  const columns = embed.getByRole('group', { name: 'Columns readers can download', exact: true });
  await expect(columns.getByRole('checkbox')).toHaveCount(2);
  await expect(columns.getByRole('checkbox', { name: 'Rate', exact: true })).toBeChecked();
  await columns.getByText('State', { exact: true }).click();
  await expect(columns.getByRole('checkbox', { name: 'State', exact: true })).toBeChecked();
  const download = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Download embed', exact: true }).click(),
  );
  return folderOf(download);
}
