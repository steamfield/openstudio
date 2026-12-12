/** Exercises server theme wording: the default, stale and refused saves, missing themes, zip restores, collisions, fonts and sign-out. */

import { parseProject } from '@openstudio/core/project';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { strToU8, zipSync } from 'fflate';
import { expect, it, onTestFinished, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { saveStatus } from '../test/autosave';
import { goToStep } from '../test/data-step';
import { woff2Bytes } from '../test/fonts';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';
import { drop, herald } from '../test/theme-editor';
import { themeFileInput } from '../test/theme-import';
import { heraldServer, ledger, record } from './server-themes.test-support';

it('sets the server default on the theme screen and starts New chart in Herald', async () => {
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
  const studio = await renderStudio({ hash: '#/themes/herald' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect
    .poll(() => commands.accountsThemes(server.key))
    .toEqual({ themes: [record(herald)], defaultId: 'herald' });
  await studio.getByRole('button', { name: 'Back to your charts', exact: true }).click();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await studio.getByRole('button', { name: 'Change over time', exact: true }).click();
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await expect
    .element(
      studio.getByRole('grid', { name: 'Theme', exact: true }).getByRole('row', { name: /Herald/ }),
    )
    .toHaveTextContent('HeraldIn use · Default for new charts · Yours');
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('The new chart did not open.');
  const saved = await (await openStore()).store.get(route.id);
  if (!saved) throw new Error('The new chart was not saved.');
  const project = parseProject(saved.body);
  expect({
    theme: chartTheme(project),
    config: project.spec.theme,
    watermark: project.spec.watermark,
  }).toEqual({
    theme: { ref: { id: 'herald', name: 'Herald' } },
    config: herald.config,
    watermark: herald.footer.attribution,
  });
});

it('keeps the draft and shows the server stale-theme sentence after another member saves', async () => {
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
  const studio = await renderStudio({ hash: '#/themes/herald' });
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('My draft');
  const other = { ...herald, name: 'Other member' };
  await commands.accountsPutTheme(server.key, other);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Theme notices', exact: true }))
    .toHaveTextContent('This theme was changed by someone else.Reload themeSave as a copy');
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(other, 2)],
    defaultId: null,
  });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('My draft');
});

// The 503 and 401 wordings are pinned by refusal-agreement.test.ts and the library's store
// tests; the font-save and Layout tests below show them through the same notices.
it('words a refused server theme save for HTTP 507', async () => {
  const server = await heraldServer();
  const send = globalThis.fetch;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = (input, init) =>
    String(input).endsWith('/themes/herald') && init?.method === 'PUT'
      ? Promise.resolve(
          Response.json(
            {
              error: {
                code: 'insufficient_storage',
                message: 'Disk full',
                requestId: 'save-refused',
              },
            },
            { status: 507 },
          ),
        )
      : send(input, init);
  const studio = await renderStudio({ hash: '#/themes/herald' });
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Unsaved draft');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Theme notices', exact: true }))
    .toHaveTextContent(`The theme was not saved. ${server.folder} is out of disk space.`);
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
});

it('words a missing theme and unused-theme deletion for the server', async () => {
  const server = await heraldServer();
  const studio = await renderStudio({ hash: '#/themes/missing' });
  await expect
    .element(studio.getByText(`This theme is not on ${server.folder}.`, { exact: true }))
    .toBeVisible();
  location.hash = '#/themes/herald';
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  await studio.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }).click();
  await expect
    .element(studio.getByRole('dialog', { name: 'Delete theme', exact: true }))
    .toHaveTextContent(
      `Delete themeNo charts on ${server.folder} use Herald.This cannot be undone. Export the theme first if you may want it back.CancelDelete theme`,
    );
});

it('restores zip themes on the server, words identical themes for its host and keeps the workspace default', async () => {
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, ledger);
  const studio = await renderStudio({ hash: '#/' });
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(ledger)],
    defaultId: null,
  });
  const zip = zipSync({
    'themes/herald.theme.json': strToU8(JSON.stringify(herald)),
    'themes/ledger.theme.json': strToU8(JSON.stringify(ledger)),
    'themes/default.json': strToU8(
      JSON.stringify({ format: 'openstudio-theme-default', version: 1, id: 'herald' }),
    ),
  });
  const original = HTMLInputElement.prototype.click;
  let picker: HTMLInputElement | undefined;
  const choose = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
    this: HTMLInputElement,
  ) {
    if (this.type === 'file') picker = this;
    else original.call(this);
  });
  onTestFinished(() => choose.mockRestore());
  await studio.getByRole('button', { name: 'Import projects', exact: true }).click();
  if (!picker) throw new Error('Import projects did not open its file picker.');
  await studio.userEvent.upload(picker, [
    new File([zip], 'themes.zip', { type: 'application/zip' }),
  ]);
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Imported 1 theme.' }))
    .toHaveTextContent(`Imported 1 theme.“Ledger” is already on ${server.folder}.`);
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald), record(ledger)],
    defaultId: null,
  });
});

it('words the whole Layout missing-theme notice for the server after its theme is deleted', async () => {
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await studio.getByRole('button', { name: 'Change over time', exact: true }).click();
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await studio
    .getByRole('grid', { name: 'Theme', exact: true })
    .getByText('Herald', { exact: true })
    .click();
  await expect
    .element(studio.getByRole('row', { name: 'Herald In use · Yours', exact: true }))
    .toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const deleted = await server.request('/themes/herald', {
    method: 'DELETE',
    headers: { 'If-Match': '"1"' },
  });
  expect(deleted.status).toBe(204);
  await cleanup();
  const mounted = await render(<App />);
  const section = mounted.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByText(`Theme not on ${server.folder}`, { exact: true }))
    .toBeVisible();
  await expect
    .element(
      section.getByText(
        `This chart uses “Herald”, which is not on ${server.folder}. It keeps its look. Import the theme or choose another to change it.`,
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .poll(async () => (await section.findElement()).textContent)
    .toBe(
      `Theme not on ${server.folder}This chart uses “Herald”, which is not on ${server.folder}. It keeps its look. Import the theme or choose another to change it.Import themeThemeClarityBroadsheetWireHigh contrastEdit themesSeries colors set in Refine stay as they are.`,
    );
});

it.each([
  false,
  true,
])('words an imported server theme collision with changed settings: %s', async (changed) => {
  const server = await heraldServer();
  const studio = await renderStudio({ hash: '#/themes/herald' });
  await studio.getByRole('button', { name: 'Import', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Import theme', exact: true });
  const theme = changed
    ? {
        ...herald,
        config: { ...herald.config, colors: { ...herald.config.colors, muted: '#123456' } },
      }
    : herald;
  await studio.userEvent.upload(
    await themeFileInput(dialog, 'Choose a file'),
    new File([JSON.stringify(theme)], 'herald.theme.json', { type: 'application/json' }),
  );
  const sentence = `“Herald” is already on ${server.folder}${changed ? ' with different settings' : ''}.`;
  await expect.element(dialog.getByText(sentence, { exact: true })).toBeVisible();
  await expect
    .element(dialog)
    .toHaveTextContent(
      `Import themeChoose a theme file exported from OpenStudio. Its fonts come with it.herald.theme.jsonChoose another file${sentence}${changed ? 'Replace changes it for the 0 charts that use it the next time they apply it.A copy is added beside it.CancelReplaceImport as a copy' : 'CancelImport theme'}`,
    );
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
});

it('words a refused uploaded-font save and asset read for the server', async () => {
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
  const send = globalThis.fetch;
  let refuseUpload = true;
  let refuseRead = false;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = (input, init) =>
    (refuseUpload && String(input).endsWith('/theme-assets') && init?.method === 'POST') ||
    (refuseRead && String(input).includes('/theme-assets/'))
      ? Promise.resolve(
          Response.json(
            { error: { code: 'unavailable', message: 'No response', requestId: 'font-refused' } },
            { status: 503 },
          ),
        )
      : send(input, init);
  const studio = await renderStudio({ hash: '#/themes/herald' });
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  const bytes = new Uint8Array(await woff2Bytes());
  await drop(studio, [new File([bytes], 'HeraldMono-Regular.woff2')]);
  await expect
    .element(studio.getByRole('textbox', { name: 'Family for font 1', exact: true }))
    .toHaveValue('Herald Mono');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Theme notices', exact: true }))
    .toHaveTextContent(`${server.folder} is not answering. Try again in a moment.`);
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
  refuseUpload = false;
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const uploaded: StudioTheme = {
    ...herald,
    fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', assetId }],
  };
  await expect
    .poll(() => commands.accountsThemes(server.key))
    .toEqual({
      themes: [record(uploaded, 2)],
      defaultId: null,
    });
  refuseRead = true;
  await cleanup();
  const mounted = await render(<App />);
  await expect
    .element(mounted.getByRole('alert').filter({ hasText: `${server.folder} is not answering.` }))
    .toHaveTextContent(`${server.folder} is not answering. Try again in a moment.`);
});

it('keeps the folder-change refusal after a theme action refreshes the server tag', async () => {
  const server = await heraldServer();
  const send = globalThis.fetch;
  let changed = false;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = (input, init) => {
    if (changed && input === './')
      return Promise.resolve(
        new Response(
          `<meta name="openstudio-server" content='${JSON.stringify({ token: 'other', folder: 'other-host', version: '1', mode: 'accounts' })}'>`,
        ),
      );
    if (changed && String(input).endsWith('/themes/herald') && init?.method === 'PUT')
      return Promise.resolve(new Response(null, { status: 403 }));
    return send(input, init);
  };
  const studio = await renderStudio({ hash: '#/themes/herald' });
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Kept draft');
  changed = true;
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Theme notices', exact: true }))
    .toHaveTextContent('OpenStudio is now serving another folder. Reload the page.');
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Kept draft');
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
});

it('words the Layout listing failure for the server after sign-out', async () => {
  const server = await accountsServer();
  const send = globalThis.fetch;
  let signedOut = false;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/themes') && !signedOut) {
      signedOut = true;
      await server.signOut(server.accounts.admin.email);
    }
    return send(input, init);
  };
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(
      section.getByText(`${server.folder} is not answering. Try again in a moment.`, {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .poll(async () => (await section.findElement()).textContent)
    .toBe(
      `${server.folder} is not answering. Try again in a moment.ThemeClarityIn useBroadsheetWireHigh contrastEdit themesSeries colors set in Refine stay as they are.`,
    );
});

it('keeps the signed-out refusal when Layout cannot set the server default', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  await studio
    .getByRole('grid', { name: 'Theme', exact: true })
    .getByText('Wire', { exact: true })
    .click();
  await studio.getByRole('button', { name: 'More for Wire', exact: true }).click();
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('menuitem', { name: 'Use for new charts', exact: true }).click();
  await expect
    .element(studio.getByRole('group', { name: 'Theme', exact: true }).getByRole('alert'))
    .toHaveTextContent('Signed out. Sign in again to save.');
  await server.signIn(server.accounts.admin.email);
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
});
