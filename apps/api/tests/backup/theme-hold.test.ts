/** Keeps theme bodies and revision indexes consistent while snapshots copy them. */
import { expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { createBackups } from '../../src/backup';
import { createFileStore } from '../../src/file-store/file-store';
import { folders, record } from '../theme-store/fixtures';

const fixture = folders();

test('theme writes started during a held backup land after the snapshot copy', async () => {
  const folder = await fixture.temp();
  const store = await createFileStore(folder, { now: () => 100 });
  let copying = false;
  const themes = await fixture.open(folder, {
    now: () => 100,
    fs: {
      ...fs,
      writeFile: async (path, data, options) => {
        if (copying) throw new Error('Theme write ran during the snapshot copy.');
        return fs.writeFile(path, data, options);
      },
    },
  });
  const input = record();
  const meta = await themes.put(input);
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const order: string[] = [];
  const backups = createBackups({
    folder,
    directory: join(folder, 'backups'),
    db: null,
    store,
    themes,
    now: () => 100,
    version: 'test',
    fs: {
      ...fs,
      rename: async (source, target) => {
        await fs.rename(source, target);
        copying = false;
      },
      copyFile: async (source, target, mode) => {
        await fs.copyFile(source, target, mode);
        if (String(source) === join(folder, 'themes/herald.theme.json')) {
          entered.resolve();
          await finish.promise;
        }
      },
    },
  });
  copying = true;
  const taking = backups.take();
  let saving: Promise<unknown> | undefined;
  try {
    await entered.promise;
    const replacement = record('herald', [], 'Replacement');
    saving = themes.put(replacement, { expectedRevision: 1 }).then(
      (meta) => {
        order.push('put');
        return meta;
      },
      (error: unknown) => error,
    );
    expect(await themes.get('herald')).toEqual({ meta, body: input.body });
    expect(order).toEqual([]);
    finish.resolve();
    const backup = await taking;
    expect(await saving).toEqual({ ...replacement.meta, revision: 2 });
    expect(await fs.readFile(join(backup.path, 'themes/herald.theme.json'), 'utf8')).toBe(
      input.body,
    );
    expect(
      JSON.parse(await fs.readFile(join(backup.path, '.openstudio/themes.json'), 'utf8')),
    ).toEqual({
      version: 1,
      themes: { herald: { revision: 1, updatedAt: 100, storedAt: 100 } },
      assets: {},
    });
    expect(await themes.get('herald')).toEqual({
      meta: { ...replacement.meta, revision: 2 },
      body: replacement.body,
    });
    expect(order).toEqual(['put']);
  } finally {
    finish.resolve();
    await taking;
    await saving;
    await store.close();
  }
});
