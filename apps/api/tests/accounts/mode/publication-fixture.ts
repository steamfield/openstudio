/** Exercise the member and reader boundaries against the real renderer, SQLite and disk. */
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import type { PublishStatus } from '@openstudio/library/publishing';
import { createApp } from '../../../src/app';
import { diskPublications } from '../../../src/file-store/publications';
import { FONT_FACES } from '../../../src/fonts';
import { createServerGeography } from '../../../src/geography';
import { createLogger } from '../../../src/logging';
import type { ReaderBuild } from '../../../src/publish/build';
import { defaultLimits } from '../../../src/publish/quota';
import type { PublishOptions } from '../../../src/publish/service';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';

export async function fixture() {
  const folder = await mkdtemp(join(tmpdir(), 'studio-publications-'));
  await mkdir(join(folder, '.openstudio/tmp'), { recursive: true });
  const accounts = accountsDeps();
  await setUp(accounts);
  await addMember(accounts, { name: 'Bea', email: 'bea@example.org' });
  await addMember(accounts, { name: 'Cal', email: 'cal@example.org' });
  const admin = await signIn(accounts, 'ada@example.org');
  const member = await signIn(accounts, 'bea@example.org');
  const colleague = await signIn(accounts, 'cal@example.org');
  const site = accounts.site;
  const store = createMemoryStore();
  const project = newProject({ ...structuredClone(revenueSpec), width: 600, height: 400 });
  const meta = await store.put({
    meta: recordFor(project, null, Date.now()),
    body: serializeProject(project),
  });
  const path = `/charts/${meta.id}/publish`;
  const storage = diskPublications(folder);
  const logs: Record<string, unknown>[] = [];
  const entries = ['embed.js', 'runtime/runtime.js', 'runtime/openchart.css'];
  const embedded = new Map(
    entries.map((name) => [`/embed/${name}`, new TextEncoder().encode(name)]),
  );
  const runtime = 'b'.repeat(64);
  embedded.set(
    '/embed/files.json',
    new TextEncoder().encode(
      JSON.stringify({
        runtime,
        entry: entries[1],
        styles: entries[2],
        loader: entries[0],
        files: entries.map((path) => ({ path, bytes: path.length, gzip: 1 })),
      }),
    ),
  );
  const assets = { embedded };
  const limits = { ...defaultLimits };
  const reader: ReaderBuild = {
    base: `${site.origin}/p/`,
    assets,
    geography: createServerGeography(),
    themes: createMemoryThemeStore(),
    bundled: await Promise.all(
      FONT_FACES.map(async (face) => ({
        ...face,
        data: await readFile(resolve(import.meta.dirname, '../../../src', face.path)),
      })),
    ),
  };
  const publishing: PublishOptions = { reader, storage, limits };
  const start = () =>
    createApp({
      mode: 'accounts',
      site,
      accounts,
      store,
      assets,
      token: '',
      version: 'test',
      folder,
      logger: createLogger('warn', {
        write(line: string) {
          logs.push(JSON.parse(line));
        },
      }),
      publishing,
    });
  let app = start();
  const request = (url: string, who: Browser = member, init: RequestInit = {}) =>
    app.request(`${site.origin}/_studio/v1${url}`, {
      ...init,
      headers: {
        host: site.host,
        origin: site.origin,
        cookie: who.cookie,
        'x-openstudio-token': who.csrf,
        'content-type': 'application/json',
        ...init.headers,
      },
    });
  const publish = (expectedVersion: number, revision = meta.revision) =>
    request(path, member, {
      method: 'POST',
      headers: { 'if-match': `"${revision}"` },
      body: JSON.stringify({ expectedVersion, noindex: true }),
    });
  const readerGet = (url: string, host = site.host) =>
    app.request(url, { headers: { host, origin: 'https://news.example.org' } });
  return {
    admin,
    member,
    colleague,
    request,
    publish,
    path,
    meta,
    store,
    project,
    readerGet,
    limits,
    logs,
    embedded,
    storage,
    db: accounts.db,
    site,
    runtime,
    restart(origin = site.origin) {
      site.origin = origin;
      site.host = new URL(origin).host;
      reader.base = `${origin}/p/`;
      app = start();
    },
    /** Restarts with a bucket behind this reader address, keeping the disk readable. */
    useBucket(base: string, bucket: PublishOptions['storage']) {
      reader.base = base;
      Object.assign(publishing, { storage: bucket, disk: storage });
      app = start();
    },
    /** Restarts without a bucket, serving and writing the disk again. */
    useDisk() {
      reader.base = `${site.origin}/p/`;
      Object.assign(publishing, { storage, disk: undefined });
      app = start();
    },
    async close() {
      accounts.db.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
export async function result(response: Response): Promise<PublishStatus> {
  const body = await response.json();
  if (response.status !== 200) throw new Error(JSON.stringify(body));
  return body;
}
