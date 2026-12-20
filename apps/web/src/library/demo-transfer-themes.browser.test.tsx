/** Move to my account copies the chart's theme and uploaded fonts without replacing server themes. */
import { wrap } from 'idb';
import { expect, test } from 'vitest';
import { THEMES_DB } from '../store/open-theme-store';
import {
  BROWSER_TITLE,
  browserChart,
  heraldWithFont,
  signedInDemo,
} from './demo-transfer.test-support';

async function serverTheme(member: { request(path: string): Promise<Response> }, id: string) {
  const response = await member.request(`/themes/${id}`);
  return response.ok ? JSON.parse((await response.json()).body) : response.status;
}

test('a moved chart brings its theme and uploaded face into the account', async () => {
  const { theme, bytes } = await heraldWithFont();
  const { studio, member, copies } = await signedInDemo({
    project: browserChart(theme),
    themes: { stored: [theme], assets: [bytes] },
  });
  expect(await serverTheme(member, 'herald')).toBe(404);
  await studio.getByRole('button', { name: 'Move to my account', exact: true }).click();
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Moved “' }))
    .toHaveTextContent(
      `Moved “${BROWSER_TITLE}” to your accountIts theme “Herald” and uploaded fonts were added to your account. The chart in this browser stays where it is.Open the copy`,
    );
  expect(await serverTheme(member, 'herald')).toEqual(theme);
  const face = await member.request(`/theme-assets/${theme.fonts[0].assetId}`);
  expect(new Uint8Array(await face.arrayBuffer())).toEqual(bytes);
  expect((await copies()).map(({ themeId }) => themeId)).toEqual(['herald']);
});

test('a different theme with the same id in the account is kept and the move is refused', async () => {
  const { theme, bytes } = await heraldWithFont();
  const theirs = { ...theme, name: 'Herald (newsroom)', fonts: [] };
  const { studio, member, copies } = await signedInDemo(
    { project: browserChart(theme), themes: { stored: [theme], assets: [bytes] } },
    {
      member: async (signedIn) => {
        const saved = await signedIn.request('/themes/herald', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' },
          body: JSON.stringify({ body: JSON.stringify(theirs), updatedAt: Date.now() }),
        });
        expect(saved.status).toBe(200);
      },
    },
  );
  await studio.getByRole('button', { name: 'Move to my account', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      `Could not move “${BROWSER_TITLE}”Your account already has a different theme called “Herald (newsroom)” with the same id. Duplicate “Herald” in this browser, apply the copy to the chart, then try again.Try again`,
    );
  expect(await serverTheme(member, 'herald')).toEqual(theirs);
  expect(await copies()).toEqual([]);
});

test('a theme whose font file is gone from this browser stops the move before anything is saved', async () => {
  const { theme, bytes } = await heraldWithFont();
  const { studio, member, copies } = await signedInDemo(
    { project: browserChart(theme), themes: { stored: [theme], assets: [bytes] } },
    {
      browser: async () => {
        const db = await wrap(indexedDB.open(THEMES_DB));
        if (!db) throw new Error('No theme database');
        await db.clear('themeAssets');
        db.close();
      },
    },
  );
  await studio.getByRole('button', { name: 'Move to my account', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      `Could not move “${BROWSER_TITLE}”This theme uses a font file that is no longer stored. Upload the font again. The chart was not copied, so it doesn’t go without its fonts.Try again`,
    );
  expect(await serverTheme(member, 'herald')).toBe(404);
  expect(await copies()).toEqual([]);
  await expect
    .element(studio.getByRole('button', { name: 'Move to my account', exact: true }))
    .toBeEnabled();
});
