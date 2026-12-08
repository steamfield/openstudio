/** Exercises server themes through accounts sessions and the real editor. */
import { parseProject } from '@openstudio/core/project';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { strToU8, zipSync } from 'fflate';
import { openDB } from 'idb';
import { expect, it, onTestFinished, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { saveStatus } from '../test/autosave';
import { goToStep } from '../test/data-step';
import { woff2Bytes } from '../test/fonts';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';
import { builtInRows, drop, herald, themeRows } from '../test/theme-editor';
import { themeFileInput } from '../test/theme-import';
import { themeCopySettled } from './browser-theme-copy';

const ledger: StudioTheme = { ...structuredClone(herald), id: 'ledger', name: 'Ledger' };

function record(theme: StudioTheme, revision = 1) {
  return {
    meta: {
      id: theme.id,
      name: theme.name,
      revision,
      updatedAt: expect.any(Number),
      status: 'ok',
      assetIds: [...new Set(theme.fonts.map(({ assetId }) => assetId))],
      editable: true,
    },
    body: JSON.stringify(theme),
  };
}

async function ready(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Themes', exact: true })
        .getByText('Clarity', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
}

async function remount(expectOffer = false) {
  await cleanup();
  location.hash = '#/themes/clarity';
  const mounted = await render(<App />);
  await expect
    .element(
      mounted
        .getByRole('grid', { name: 'Themes', exact: true })
        .getByText('Clarity', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(mounted.getByRole('region', { name: 'Browser theme copy', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
  if (expectOffer) {
    await expect
      .element(mounted.getByRole('button', { name: 'Copy themes', exact: true }))
      .toBeVisible();
  } else {
    expect(
      await mounted.getByRole('button', { name: 'Copy themes', exact: true }).elements(),
    ).toEqual([]);
  }
  return mounted;
}

it('copies both browser themes, keeps the server default empty and remembers the completed copy after remount', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({
    hash: '#/themes/clarity',
    themes: { stored: [herald, ledger], defaultId: 'herald' },
  });
  const offer = studio.getByRole('region', { name: 'Browser theme copy', exact: true });
  await expect
    .element(offer)
    .toHaveTextContent(
      `Copy this browser's themes to ${server.folder}?This browser has 2 themes that are not on the server. Copying shares them with everyone who signs in to ${server.folder}.Copy themesDon't copy`,
    );
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect.element(offer).toHaveTextContent(`Copied 2 themes to ${server.folder}.`);
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald), record(ledger)],
    defaultId: null,
  });
  await expect
    .poll(() => themeRows(studio))
    .toEqual([...builtInRows, 'HeraldNo charts', 'LedgerNo charts']);
  expect(themeCopySettled(server.folder)).toBe(true);
  await remount();
});

it('declines without changing the server and keeps the offer gone after remount', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/themes/clarity', themes: { stored: [herald] } });
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy' }))
    .toHaveTextContent(
      `Copy this browser's themes to ${server.folder}?This browser has 1 theme that is not on the server. Copying shares them with everyone who signs in to ${server.folder}.Copy themesDon't copy`,
    );
  await studio.getByRole('button', { name: "Don't copy", exact: true }).click();
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
  expect(themeCopySettled(server.folder)).toBe(true);
  await remount();
});

it('copies collisions beside the server theme and reports identical themes with server wording', async () => {
  const server = await accountsServer();
  const other = {
    ...herald,
    config: { ...herald.config, colors: { ...herald.config.colors, muted: '#123456' } },
  };
  await commands.accountsPutTheme(server.key, other);
  await commands.accountsPutTheme(server.key, ledger);
  const studio = await renderStudio({
    hash: '#/themes/clarity',
    themes: { stored: [herald, ledger] },
  });
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy' }))
    .toHaveTextContent(
      `Copied 1 theme to ${server.folder}.“Herald” was imported as “Copy of Herald”.“Ledger” is already on ${server.folder}.`,
    );
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [
      record({ ...herald, id: 'copy-of-herald', name: 'Copy of Herald' }),
      record(other),
      record(ledger),
    ],
    defaultId: null,
  });
});

it('offers no copy when this browser has no stored themes', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/themes/clarity' });
  await ready(studio);
  expect(await studio.getByRole('button', { name: 'Copy themes', exact: true }).elements()).toEqual(
    [],
  );
  expect(themeCopySettled(server.folder)).toBe(false);
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
});

it('keeps folder themes in this browser and never offers a server copy', async () => {
  const studio = await renderStudio({
    store: 'local',
    hash: '#/themes/clarity',
    themes: { stored: [herald] },
  });
  await expect.poll(() => themeRows(studio)).toEqual([...builtInRows, 'HeraldNo charts']);
  await studio
    .getByRole('grid', { name: 'Themes', exact: true })
    .getByText('Herald', { exact: true })
    .click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  expect(
    await studio.getByRole('region', { name: 'Browser theme copy', exact: true }).elements(),
  ).toEqual([]);
});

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

it('does not settle the host until copying has finished', async () => {
  const server = await accountsServer();
  await renderStudio({ hash: '#/themes/clarity', themes: { stored: [herald] } });
  const send = globalThis.fetch;
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  onTestFinished(() => {
    release();
    globalThis.fetch = send;
  });
  // The store captures fetch at bootstrap; hold its browser network boundary instead.
  const original = window.fetch;
  // Remount so the HTTP store captures the held transport.
  await cleanup();
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/themes/herald') && init?.method === 'PUT') {
      entered();
      await gate;
    }
    return original(input, init);
  };
  const mounted = await render(<App />);
  await mounted.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await started;
  expect(themeCopySettled(server.folder)).toBe(false);
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
  release();
  await expect
    .element(mounted.getByRole('region', { name: 'Browser theme copy' }))
    .toHaveTextContent(`Copied 1 theme to ${server.folder}.`);
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
  expect(themeCopySettled(server.folder)).toBe(true);
});

it('reports damaged browser themes while copying readable themes and settling the host', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({
    hash: '#/themes/clarity',
    themes: {
      stored: [herald],
      raw: [
        {
          meta: {
            id: 'broken',
            name: 'Broken',
            revision: 1,
            updatedAt: 1,
            status: 'damaged',
            assetIds: [],
            editable: true,
          },
          body: '{broken',
        },
      ],
    },
  });
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy' }))
    .toHaveTextContent(
      `Copied 1 theme to ${server.folder}.“broken” could not be read when this backup was made.`,
    );
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
  expect(themeCopySettled(server.folder)).toBe(true);
});

it('reports a partial copy failure and still settles the host', async () => {
  const server = await accountsServer();
  const send = globalThis.fetch;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = (input, init) =>
    String(input).endsWith('/themes/ledger') && init?.method === 'PUT'
      ? Promise.resolve(
          Response.json(
            {
              error: {
                code: 'insufficient_storage',
                message: 'The server disk is full.',
                requestId: 'copy-refused',
              },
            },
            { status: 507 },
          ),
        )
      : send(input, init);
  const studio = await renderStudio({
    hash: '#/themes/clarity',
    themes: { stored: [herald, ledger] },
  });
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy' }))
    .toHaveTextContent(`Copied 1 theme to ${server.folder}.The server disk is full.`);
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
  expect(themeCopySettled(server.folder)).toBe(true);
  await remount();
});

it.each([
  'unavailable',
  'newer',
])('offers no copy and does not settle when browser IndexedDB is %s', async (problem) => {
  const server = await accountsServer();
  if (problem === 'unavailable') {
    const original = IDBFactory.prototype.open;
    const spy = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
      this: IDBFactory,
      name,
      version,
    ) {
      if (name === THEMES_DB) throw new DOMException('Denied', 'SecurityError');
      return original.call(this, name, version);
    });
    onTestFinished(() => spy.mockRestore());
  }
  const studio = await renderStudio({ hash: '#/' });
  if (problem === 'newer') {
    const db = await openDB(THEMES_DB, 2);
    db.close();
  }
  location.hash = '#/themes/clarity';
  await ready(studio);
  expect(await studio.getByRole('button', { name: 'Copy themes', exact: true }).elements()).toEqual(
    [],
  );
  expect(themeCopySettled(server.folder)).toBe(false);
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
});

it.each([
  {
    status: 507,
    code: 'insufficient_storage',
    message: 'Disk full',
    expected: (host: string) => `The theme was not saved. ${host} is out of disk space.`,
  },
  {
    status: 503,
    code: 'unavailable',
    message: 'No response',
    expected: (host: string) => `${host} is not answering. Try again in a moment.`,
  },
  {
    status: 401,
    code: 'signed_out',
    message: 'Signed out. Sign in again to save.',
    expected: (_host: string) => 'Signed out. Sign in again to save.',
  },
])('words a refused server theme save for HTTP $status', async ({
  status,
  code,
  message,
  expected,
}) => {
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
  const send = globalThis.fetch;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = (input, init) =>
    String(input).endsWith('/themes/herald') && init?.method === 'PUT'
      ? Promise.resolve(
          Response.json({ error: { code, message, requestId: 'save-refused' } }, { status }),
        )
      : send(input, init);
  const studio = await renderStudio({ hash: '#/themes/herald' });
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Unsaved draft');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Theme notices', exact: true }))
    .toHaveTextContent(expected(server.folder));
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
});

it('words a missing theme and unused-theme deletion for the server', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/themes/missing' });
  await expect
    .element(studio.getByText(`This theme is not on ${server.folder}.`, { exact: true }))
    .toBeVisible();
  await commands.accountsPutTheme(server.key, herald);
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

it('keeps the browser offer after copying is refused by the signed-out server', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({
    hash: '#/themes/clarity',
    themes: { stored: [herald, ledger] },
  });
  await expect
    .element(studio.getByRole('button', { name: 'Copy themes', exact: true }))
    .toBeVisible();
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy', exact: true }))
    .toHaveTextContent(
      `Copied 0 themes to ${server.folder}.Signed out. Sign in again to save.Signed out. Sign in again to save.`,
    );
  expect(themeCopySettled(server.folder)).toBe(false);
  await server.signIn(server.accounts.admin.email);
  await remount(true);
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
});

it('does not settle after a browser database upgrade prevents every theme from being backed up', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/themes/clarity', themes: { stored: [herald] } });
  await expect
    .element(studio.getByRole('button', { name: 'Copy themes', exact: true }))
    .toBeVisible();
  const upgraded = await openDB(THEMES_DB, 2);
  upgraded.close();
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy', exact: true }))
    .toHaveTextContent(
      `Copied 0 themes to ${server.folder}.The themes could not be backed up: This browser could not access the theme library.`,
    );
  expect(themeCopySettled(server.folder)).toBe(false);
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
});

it.each([
  false,
  true,
])('offers and copies one browser theme with an identical server theme present: %s', async (identical) => {
  const server = await accountsServer();
  if (identical) await commands.accountsPutTheme(server.key, ledger);
  const studio = await renderStudio({
    hash: '#/themes/clarity',
    themes: { stored: identical ? [herald, ledger] : [herald] },
  });
  const offer = studio.getByRole('region', { name: 'Browser theme copy', exact: true });
  await expect
    .element(offer)
    .toHaveTextContent(
      `Copy this browser's themes to ${server.folder}?This browser has 1 theme that is not on the server. Copying shares them with everyone who signs in to ${server.folder}.Copy themesDon't copy`,
    );
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect
    .element(offer)
    .toHaveTextContent(
      `Copied 1 theme to ${server.folder}.${identical ? `“Ledger” is already on ${server.folder}.` : ''}`,
    );
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: identical ? [record(herald), record(ledger)] : [record(herald)],
    defaultId: null,
  });
});

it('settles without an offer when every browser theme is already on the server unchanged', async () => {
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
  const studio = await renderStudio({ hash: '#/themes/clarity', themes: { stored: [herald] } });
  await ready(studio);
  expect(await studio.getByRole('button', { name: 'Copy themes', exact: true }).elements()).toEqual(
    [],
  );
  expect(themeCopySettled(server.folder)).toBe(true);
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
  await remount();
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
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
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
  const server = await accountsServer();
  await commands.accountsPutTheme(server.key, herald);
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
