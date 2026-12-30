/** Exercises offering and copying this browser's themes to the server: the offer, collisions, partial failures and when the host settles. */

import { openDB } from 'idb';
import { passthrough } from 'msw';
import { expect, it, onTestFinished, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { THEMES_DB } from '../store/open-theme-store';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { localRoute, refuseRequests } from '../test/network/studio-server';
import { sharedAccountsServer } from '../test/shared-server';
import { renderStudio } from '../test/studio';
import { builtInRows, herald, themeRows } from '../test/theme-editor';
import { themeCopySettled } from './browser-theme-copy';
import { heraldServer, ledger, record } from './server-themes.test-support';

// Tests that leave server themes unchanged share these two servers; tests that save a theme,
// set a default or sign out start their own with accountsServer().
const emptyServer = sharedAccountsServer();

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
  const server = await emptyServer();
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
  const server = await emptyServer();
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

it('does not settle the host until copying has finished', async () => {
  const server = await accountsServer();
  await renderStudio({ hash: '#/themes/clarity', themes: { stored: [herald] } });
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  onTestFinished(() => release());
  network.use(
    localRoute(
      'PUT',
      (path) => path.endsWith('/themes/herald'),
      async () => {
        entered();
        await gate;
        return passthrough();
      },
    ),
  );
  await cleanup();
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

it('reports a partial copy failure and retries only Ledger before settling the host', async () => {
  const server = await accountsServer();
  let full = true;
  network.use(
    refuseRequests(
      'PUT',
      (path) => path.endsWith('/themes/ledger'),
      {
        status: 507,
        code: 'insufficient_storage',
        message: 'The server disk is full.',
        requestId: 'copy-refused',
      },
      () => full,
    ),
  );
  const studio = await renderStudio({
    hash: '#/themes/clarity',
    themes: { stored: [herald, ledger] },
  });
  await studio.getByRole('button', { name: 'Copy themes', exact: true }).click();
  await expect
    .element(studio.getByText('Ledger. The server disk is full.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByText(`Copied 1 theme to ${server.folder}.`, { exact: true }))
    .toBeVisible();
  expect(await commands.accountsThemes(server.key)).toEqual({
    themes: [record(herald)],
    defaultId: null,
  });
  expect(themeCopySettled(server.folder)).toBe(false);
  full = false;
  await studio.getByRole('button', { name: 'Retry 1 theme', exact: true }).click();
  await expect
    .poll(() => commands.accountsThemes(server.key))
    .toEqual({ themes: [record(herald), record(ledger)], defaultId: null });
  await expect
    .element(studio.getByRole('region', { name: 'Browser theme copy' }))
    .toHaveTextContent(`Copied 1 theme to ${server.folder}.`);
  expect(themeCopySettled(server.folder)).toBe(true);
  await remount();
});

it.each(['unavailable', 'newer'])(
  'offers no copy and does not settle when browser IndexedDB is %s',
  async (problem) => {
    const server = await emptyServer();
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
    expect(
      await studio.getByRole('button', { name: 'Copy themes', exact: true }).elements(),
    ).toEqual([]);
    expect(themeCopySettled(server.folder)).toBe(false);
    expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
  },
);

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
      `Copied 0 themes to ${server.folder}.Herald. Signed out. Sign in again to save.Ledger. Signed out. Sign in again to save.`,
    );
  expect(themeCopySettled(server.folder)).toBe(false);
  await server.signIn(server.accounts.admin.email);
  await remount(true);
  expect(await commands.accountsThemes(server.key)).toEqual({ themes: [], defaultId: null });
});

it('does not settle after a browser database upgrade prevents every theme from being backed up', async () => {
  const server = await emptyServer();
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

it.each([false, true])(
  'offers and copies one browser theme with an identical server theme present: %s',
  async (identical) => {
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
  },
);

it('settles without an offer when every browser theme is already on the server unchanged', async () => {
  const server = await heraldServer();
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
