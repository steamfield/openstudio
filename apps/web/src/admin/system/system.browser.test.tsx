/** Exercises the System page and disk warning through the real accounts server. */
import { expect, onTestFinished, test } from 'vitest';
import { commands, page } from 'vitest/browser';
import type { SystemStatus } from '../../accounts/api';
import { accountsServer } from '../../test/local-server';
import { network } from '../../test/network/browser';
import { holdStudioRequest } from '../../test/network/studio-server';
import { renderStudio } from '../../test/studio';

const size = String.raw`\d+(?:\.\d)? (?:bytes|KB|MB|GB|TB)`;

/** Reads each complete health row through accessible roles. */
function healthRows(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return studio
    .getByRole('table', { name: 'Health', exact: true })
    .getByRole('row')
    .elements()
    .map((row) =>
      page
        .elementLocator(row)
        .getByRole('cell')
        .elements()
        .map((cell) => cell.textContent),
    );
}

test('the whole System page reports the real server and its exact backup command', async () => {
  // This case expects a healthy disk even on a nearly full development machine.
  const server = await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.37' } });
  const status: SystemStatus = await (await server.request('/admin/system')).json();
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .element(studio.getByRole('tab', { name: 'System', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  const version = studio.getByRole('region', { name: 'Version', exact: true });
  await expect.poll(() => version.element().textContent).toBe(`Version${server.version}`);
  const url = `http://127.0.0.1:${new URL(status.url.configured).port}`;
  await expect
    .poll(() => studio.getByRole('region', { name: 'Address', exact: true }).element().textContent)
    .toBe(
      `AddressThe configured public URL comes from OPENSTUDIO_PUBLIC_URL.Configured${url}In use by this page${window.location.origin}This page is open at a different addressInvite and reset links, and sign-in, use ${url}. Open the server there, or set OPENSTUDIO_PUBLIC_URL to the address people use and restart it.`,
    );
  await expect
    .element(studio.getByText(new RegExp(`^${size} used of ${size} on the disk holding `)))
    .toBeVisible();
  expect(
    studio.getByText(new RegExp(`^${size} used of ${size} on the disk holding `)).element()
      .textContent,
  ).toMatch(new RegExp(`on the disk holding ${status.storage.folder}$`));
  await expect.element(studio.getByText('No backups yet.', { exact: true })).toBeVisible();
  await expect
    .element(
      studio.getByText(
        `Snapshots go to ${status.storage.folder}/backups. Set OPENSTUDIO_BACKUP_DIR to keep them on a second volume.`,
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .poll(
      () =>
        studio
          .getByRole('region', { name: 'From the command line on the host', exact: true })
          .element().textContent,
    )
    .toBe(`openstudio backup ${status.storage.folder}`);
  await expect
    .element(
      studio.getByText(new RegExp(`^The data folder holds ${size}, not counting backups\\.$`)),
    )
    .toBeVisible();
  await expect
    .poll(() => healthRows(studio))
    .toEqual([
      [
        'OK',
        expect.stringMatching(
          new RegExp(`^server.db, ${size}, schema version ${status.database.schema}$`),
        ),
      ],
      ['OK', expect.stringMatching(new RegExp(`^${size} free$`))],
      ['', expect.stringMatching(/^\d+ \w+(?: \d{4})? at \d{2}:\d{2}, \d+ minutes?$/)],
    ]);
  expect(
    studio
      .getByRole('table', { name: 'Health', exact: true })
      .getByRole('rowheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Database', 'Disk', 'Running since']);
  await expect.element(studio.getByText(/^The data folder's disk is /)).not.toBeInTheDocument();
});

test('Back up now holds the button and refreshes the last snapshot after release', async () => {
  const server = await accountsServer();
  const held = Promise.withResolvers<void>();
  onTestFinished(() => held.resolve());
  network.use(holdStudioRequest('/backups', held.promise, { method: 'POST' }));
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect.element(studio.getByText('No backups yet.', { exact: true })).toBeVisible();
  const button = studio.getByRole('button', { name: 'Back up now', exact: true });
  await button.click();
  await expect.element(button).toBeDisabled();
  await expect
    .element(
      studio.getByRole('status', {
        name: 'Backing up. Saves wait until the copy is done, about a minute.',
        exact: true,
      }),
    )
    .toBeVisible();
  held.resolve();
  await expect
    .element(studio.getByText(new RegExp(`^Last backup today at \\d{2}:\\d{2}, ${size}$`)))
    .toBeVisible();
  await expect.element(button).toBeEnabled();
  const status: SystemStatus = await (await server.request('/admin/system')).json();
  if (!status.backups.last) throw new Error('The completed snapshot was not listed.');
  const { name, path, ...manifest } = status.backups.last;
  expect(JSON.parse(await commands.localRead(server.key, `backups/${name}/backup.json`))).toEqual(
    manifest,
  );
});

test('a failed backup preserves the server sentence and re-enables Back up now', async () => {
  const server = await accountsServer();
  const status: SystemStatus = await (await server.request('/admin/system')).json();
  await commands.localWrite(server.key, 'backups', 'not a folder');
  const studio = await renderStudio({ hash: '#/admin/system' });
  const button = studio.getByRole('button', { name: 'Back up now', exact: true });
  await button.click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe(
      `Cannot write the backup to ${status.storage.folder}/backups. Check that the folder exists and OpenStudio can write to it.`,
    );
  await expect.element(studio.getByText('No backups yet.', { exact: true })).toBeVisible();
  await expect.element(button).toBeEnabled();
});

test('a member is refused System sections and sees no disk banner', async () => {
  await accountsServer({ as: 'member' });
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .poll(
      () =>
        studio.getByRole('tabpanel', { name: 'System', exact: true }).getByRole('alert').element()
          .textContent,
    )
    .toBe('Your role does not allow this.');
  await expect
    .element(studio.getByRole('heading', { name: 'Version', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByText(/^The data folder's disk is /)).not.toBeInTheDocument();
});

test('a session ended after status loaded refuses the backup with the signed-out sentence', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect.element(studio.getByText('No backups yet.', { exact: true })).toBeVisible();
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('button', { name: 'Back up now', exact: true }).click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Signed out. Sign in again to save.');
});

test('an address mismatch uses the configured public URL and omits Same as configured', async () => {
  const server = await accountsServer({ publicUrl: 'localhost' });
  const status: SystemStatus = await (await server.request('/admin/system')).json();
  const studio = await renderStudio({ hash: '#/admin/system' });
  const configured = `http://localhost:${new URL(status.url.configured).port}`;
  const current = window.location.origin;
  const address = studio.getByRole('region', { name: 'Address', exact: true });
  await expect
    .poll(() => address.element().textContent)
    .toBe(
      `AddressThe configured public URL comes from OPENSTUDIO_PUBLIC_URL.Configured${configured}In use by this page${current}This page is open at a different addressInvite and reset links, and sign-in, use ${configured}. Open the server there, or set OPENSTUDIO_PUBLIC_URL to the address people use and restart it.`,
    );
  await expect
    .poll(() => address.getByRole('status').element().textContent)
    .toBe(
      `This page is open at a different addressInvite and reset links, and sign-in, use ${configured}. Open the server there, or set OPENSTUDIO_PUBLIC_URL to the address people use and restart it.`,
    );
  await expect.element(address.getByText(current, { exact: true })).toHaveClass('text-warning');
  await expect
    .element(address.getByText('Same as configured.', { exact: true }))
    .not.toBeInTheDocument();
});

test('the server low-disk warning appears on System and Members with 95 percent health and meter', async () => {
  const server = await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.95' } });
  const status: SystemStatus = await (await server.request('/admin/system')).json();
  expect(status.storage.warning).toBe('low');
  const studio = await renderStudio({ hash: '#/admin/system' });
  const banner = studio
    .getByRole('status')
    .filter({ hasText: "The data folder's disk is 95% full" });
  const body = `free on the disk holding ${status.storage.folder}. Saves stop when it is full. Delete old snapshots in ${status.storage.folder}/backups, or move backups to a second volume with OPENSTUDIO_BACKUP_DIR. Only admins see this.`;
  await expect
    .poll(() => banner.element().textContent)
    .toMatch(new RegExp(`^The data folder's disk is 95% full${size} `));
  expect(banner.element().textContent).toBe(
    `The data folder's disk is 95% full${banner.element().textContent?.match(new RegExp(size))?.[0]} ${body}`,
  );
  await expect
    .element(studio.getByRole('meter', { name: 'Disk used', exact: true }))
    .toHaveAttribute('aria-valuenow', '95');
  await expect
    .poll(() => healthRows(studio)[1])
    .toEqual(['95% used', expect.stringMatching(new RegExp(`^${size} free$`))]);
  await studio.getByRole('tab', { name: 'Members', exact: true }).click();
  await expect.element(studio.getByRole('table', { name: 'Members', exact: true })).toBeVisible();
  await expect.element(banner).toBeVisible();
});

test('the near-miss server disk usage of 89 percent has OK health and no banner', async () => {
  const server = await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.89' } });
  const status: SystemStatus = await (await server.request('/admin/system')).json();
  expect(status.storage.warning).toBe(null);
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .element(studio.getByRole('meter', { name: 'Disk used', exact: true }))
    .toHaveAttribute('aria-valuenow', '89');
  await expect
    .poll(() => healthRows(studio)[1])
    .toEqual(['OK', expect.stringMatching(new RegExp(`^${size} free$`))]);
  await expect.element(studio.getByText(/^The data folder's disk is /)).not.toBeInTheDocument();
});
