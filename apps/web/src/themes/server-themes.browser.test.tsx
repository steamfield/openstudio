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
import { goToStep } from '../test/data-step';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';
import { builtInRows, herald, themeRows } from '../test/theme-editor';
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
      assetIds: [],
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

async function remount() {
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
  expect(
    await mounted.getByRole('button', { name: 'Copy themes', exact: true }).elements(),
  ).toEqual([]);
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
      `Copy this browser's themes to ${server.folder}?This browser has 1 theme that are not on the server. Copying shares them with everyone who signs in to ${server.folder}.Copy themesDon't copy`,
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
