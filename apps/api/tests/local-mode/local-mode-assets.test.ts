/** Covers local mode serving the editor page and assets, and its owner-only token file. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readdir, readFile, realpath, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp } from '../../src/app';
import { readOrCreateToken } from '../../src/token';
import { assetSource, fixture, readTag, request, servers } from './local-mode.test-support';

afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});

test.each(['dir', 'embedded'] as const)(
  '%s: the editor HTML has exactly one escaped server tag, no-store, and the optional folder label',
  async (source) => {
    const folderLabel = `/Charts/"'<>&日本語$&`;
    const { assets, options } = await fixture({ folderLabel });
    // An existing injected tag must be replaced, rather than accumulated.
    await writeFile(
      join(assets, 'index.html'),
      '<html><head><meta name="openstudio-server" content="old"><META NAME=openstudio-server content=y></head><body>Editor</body></html>',
    );
    const app = createApp({ ...options, assets: await assetSource(assets, source) });
    for (const path of ['/', '/some/path', '/index.html']) {
      const response = await request(app, path);
      const html = await response.text();
      expect([response.status, response.headers.get('cache-control'), readTag(html)]).toEqual([
        200,
        'no-store',
        { token: 'folder-token', folder: folderLabel, version: '1.2.3' },
      ]);
      expect(html).toBe(
        '<html><head><meta name="openstudio-server" content="{&quot;token&quot;:&quot;folder-token&quot;,&quot;folder&quot;:&quot;/Charts/\\&quot;&#39;&lt;&gt;&amp;日本語$&amp;&quot;,&quot;version&quot;:&quot;1.2.3&quot;}"></head><body>Editor</body></html>',
      );
    }
  },
);

test.each(['dir', 'embedded'] as const)(
  '%s: assets serve file bytes and MIME, and refuse encoded traversal or any symlink component',
  async (source) => {
    const { folder, assets, options } = await fixture();
    const outside = join(folder, 'outside.txt');
    await writeFile(outside, 'private sentinel');
    await symlink(outside, join(assets, 'linked.txt'));
    await symlink(join(assets, 'app.js'), join(assets, 'internal-link.js'));
    await symlink(folder, join(assets, 'linked-dir'));
    await writeFile(join(assets, 'LICENSE'), 'extensionless asset');
    const selected = await assetSource(assets, source);
    if ('embedded' in selected) {
      // Even a map carrying a traversal key must not make that path reachable.
      selected.embedded = new Map([
        ...selected.embedded,
        ['/../outside.txt', new TextEncoder().encode('private sentinel')],
      ]);
    }
    const app = createApp({ ...options, assets: selected });
    for (const path of [
      '/..%2Foutside.txt',
      '/%252e%252e%252foutside.txt',
      '/..%5Coutside.txt',
      '/outside.txt%00.js',
      '/%2e%2e/outside.txt',
      '/%2e%2e%2foutside.txt',
      '/linked-dir%2foutside.txt',
      '/linked.txt',
      '/internal-link.js',
      '/linked-dir/outside.txt',
      '/bad%ZZ.js',
    ]) {
      const response = await request(app, path);
      expect([response.status, await readFile(outside, 'utf8')]).toEqual([404, 'private sentinel']);
      expect(await response.text()).not.toContain('private sentinel');
    }
    const linkedRoot = join(folder, 'asset-root');
    await symlink(assets, linkedRoot);
    const rooted = createApp({ ...options, assets: await assetSource(linkedRoot, source) });
    for (const path of ['/app.js', '//app.js', '/app.js/']) {
      const response = await request(rooted, path);
      expect([
        response.status,
        response.headers.get('content-type'),
        await response.text(),
      ]).toEqual([200, 'text/javascript; charset=utf-8', 'export const editor = true;']);
    }
    const extensionless = await request(app, '/LICENSE');
    expect([extensionless.status, await extensionless.text()]).toEqual([
      200,
      'extensionless asset',
    ]);
  },
);

test('the token is owner-only and persists across two apps for the same real folder', async () => {
  const { folder, options } = await fixture();
  const token = await readOrCreateToken(await realpath(folder));
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  expect((await stat(join(folder, '.openstudio/token'))).mode & 0o777).toBe(0o600);
  expect(await readFile(join(folder, '.openstudio/token'), 'utf8')).toBe(token);
  for (let instance = 0; instance < 2; instance++) {
    const persisted = await readOrCreateToken(folder);
    const response = await request(createApp({ ...options, token: persisted }), '/');
    expect(readTag(await response.text())).toEqual({ token, folder, version: '1.2.3' });
  }
});

test.each([
  ['empty', '', 0o600],
  ['invalid', 'not-a-token', 0o600],
  ['newline-terminated', `${'a'.repeat(64)}\n`, 0o600],
  ['overly permissive', 'b'.repeat(64), 0o644],
])('repairs a %s token file while retaining valid trimmed hex tokens', async (_, text, mode) => {
  const { folder } = await fixture();
  await mkdir(join(folder, '.openstudio'));
  const path = join(folder, '.openstudio/token');
  await writeFile(path, text, { mode });
  const token = await readOrCreateToken(folder);
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  const valid = /^[a-f0-9]{64}$/.test(text.trim());
  if (valid) expect(token).toBe(text.trim());
  expect(await readFile(path, 'utf8')).toBe(valid ? text : token);
  expect((await stat(path)).mode & 0o777).toBe(0o600);
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['token']);
  expect(await readOrCreateToken(folder)).toBe(token);
});
