/** Serializes publication, takedown and deletion against a single accounts folder. */

import { parseProject } from '@openstudio/core/project';
import { type PublishedFile, publishedFingerprint } from '@openstudio/core/published-folder';
import { unavailablePage } from '@openstudio/core/published-page';
import { ChartNotFoundError, ForbiddenError, StaleWriteError } from '@openstudio/library/errors';
import {
  type PublishInput,
  PublishRefusedError,
  StaleVersionError,
} from '@openstudio/library/publishing';
import { statusFor } from '@openstudio/library/wire';
import type { AccountsDeps } from '../accounts/deps';
import type { Member } from '../accounts/types';
import type { Logger } from '../logging';
import type { RouteStore } from '../routes/charts';
import { diskReaderBase, type ReaderAddresses } from './addresses';
import { buildPublication, type ReaderBuild, replacementAssets } from './build';
import { storedFile } from './inventory';
import {
  commitFiles,
  type PublicationStore,
  recoverFiles,
  rollback,
  sharedHere,
  stageFiles,
} from './journal';
import { currentLocation } from './location';
import { defaultLimits } from './quota';
import {
  editionKeys,
  editions,
  newPublicId,
  publication,
  publicationStatus,
  publishedCharts,
  publishingEnabled,
  recordEdition,
  recordTakedown,
  retainedVersions,
  setPublishingEnabled,
} from './records';
import type { PublishStorage } from './storage';
import { publicationWriter } from './writer';

export interface PublishOptions {
  storage: PublishStorage;
  /** This server's own disk, when `storage` is a bucket. It still serves what was published there. */
  disk?: PublishStorage;
  writer?: ReturnType<typeof publicationWriter>;
  reader: ReaderBuild;
  limits?: typeof defaultLimits;
}

interface Dependencies extends PublishOptions {
  accounts: AccountsDeps;
  store: RouteStore;
  logger: Logger;
}

/**
 * Serialize publications, takedowns and chart removal under the server folder lock.
 * Writes reject stale revisions and versions with StaleWriteError or StaleVersionError.
 * ForbiddenError and ChartNotFoundError cover access and missing charts. PublishRefusedError
 * covers rendering, quotas, storage and a delete of a live chart (publish_live).
 */
export function createPublishing(deps: Dependencies) {
  const { db } = deps.accounts;
  const writer = deps.writer ?? publicationWriter();
  const write = publicationQueue(deps, writer);
  const addresses = readerAddresses(deps);
  return {
    async status(id: string, actor: Member) {
      const row = publication(db, id);
      const chart = await deps.store.get(id, { assistant: false });
      if (!chart && !row) throw new ChartNotFoundError(id);
      const fingerprint =
        chart && row?.published ? publishedFingerprint(parseProject(chart.body)) : undefined;
      return publicationStatus(db, id, actor, { addresses, fingerprint });
    },
    list: () => ({ enabled: publishingEnabled(db), charts: publishedCharts(db, addresses) }),
    configure(enabled: boolean) {
      const changed = publishingEnabled(db) !== enabled;
      setPublishingEnabled(db, enabled);
      return { enabled, changed };
    },
    publish: (id: string, actor: Member, revision: number, input: PublishInput) =>
      write((state) => publish(deps, state, { id, actor, revision, input })),
    unpublish: (id: string, actor: Member, version: number) =>
      write((state) =>
        takedown(state, id, actor, { version, addresses, assets: deps.reader.assets }),
      ),
    deleteChart: (id: string, remove: () => Promise<void>) =>
      writer.hold(async () => {
        if (publication(db, id)?.published) throw new PublishRefusedError('publish_live');
        await remove();
      }),
  };
}

export type Publishing = ReturnType<typeof createPublishing>;

async function ensureRevision(store: RouteStore, id: string, revision: number) {
  const current = await store.getMeta(id);
  if (!current || current.deletedAt !== undefined) throw new ChartNotFoundError(id);
  if (current.revision !== revision) throw new StaleWriteError('This chart has changed.', current);
}

interface Request {
  id: string;
  actor: Member;
  revision: number;
  input: PublishInput;
}

async function publish(
  deps: Dependencies,
  state: PublicationStore,
  { id, actor, revision, input }: Request,
) {
  const { db, now, storage } = state;
  if (!publishingEnabled(db)) throw new PublishRefusedError('publish_off');
  const row = publication(db, id);
  if ((row?.version ?? 0) !== input.expectedVersion) throw new StaleVersionError(row?.version ?? 0);
  const project = await readRevision(deps, id, revision);
  const publicId = row?.publicId ?? newPublicId(db, deps.accounts.clock);
  const version = (row?.version ?? 0) + 1;
  const noindex = input.noindex || Boolean(deps.reader.reportUrl);
  const { built, runtime } = await buildPublication(deps.reader, project, {
    publicId,
    version,
    noindex,
  });
  const fingerprint = publishedFingerprint(project);
  const files = await stageFiles(state, built.files, actor.id);
  for (const file of files) if (file.cache !== 'stable') await storage.put(file);
  await ensureRevision(deps.store, id, revision);
  if (!publishingEnabled(db)) throw new PublishRefusedError('publish_off');
  // An external reader can see the index immediately. A later save belongs to the next
  // correction and must not roll back the assets that the new index already references.
  for (const file of files) if (file.cache === 'stable') await storage.put(file);
  const remove = editionKeys(editions(db, id).slice(retainedVersions - 1));
  commitFiles(state, files, {
    remove,
    member: actor.id,
    record: () =>
      recordEdition(db, {
        chartId: id,
        version,
        publicId,
        now,
        actor,
        runtime,
        built,
        noindex,
        fingerprint,
      }),
  });
  return publicationStatus(db, id, actor, { addresses: readerAddresses(deps), fingerprint });
}

function readerAddresses({ reader, accounts }: Dependencies): ReaderAddresses {
  return { base: reader.base, disk: diskReaderBase(accounts.site) };
}

async function takedown(
  state: PublicationStore,
  id: string,
  actor: Member,
  {
    version,
    addresses,
    assets,
  }: { version: number; addresses: ReaderAddresses; assets: ReaderBuild['assets'] },
) {
  const { db, storage } = state;
  const row = publication(db, id);
  if (!row?.published) throw new ChartNotFoundError(id);
  if (row.publishedBy !== actor.id && actor.role !== 'admin')
    throw new ForbiddenError('Only the publisher or an admin can unpublish this chart.');
  if (version !== row.version) throw new StaleVersionError(row.version);
  const prefix = `c/${row.publicId}/`;
  const pinned = editions(db, id);
  // After a move, the runtime the page reports its height through and the chart's loader have to
  // follow it.
  const own = `runtime/${pinned[0].runtime}/runtime.js`;
  const here = currentLocation(db);
  const complete =
    storedFile(db, `${prefix}embed.js`)?.location === here && (await sharedHere(state, own, here));
  const runtime = complete ? { entry: own, files: [] } : await replacementAssets(assets, prefix);
  const page: PublishedFile = {
    key: `${prefix}index.html`,
    cache: 'stable',
    contentType: 'text/html; charset=utf-8',
    contents: unavailablePage(Math.min(row.height, 10000), addresses.base + runtime.entry),
  };
  const files = await stageFiles(state, [...runtime.files, page], null);
  for (const file of files) await storage.put(file);
  const remove = [...editionKeys(pinned), `${prefix}fallback.png`];
  const purge = [...remove, page.key, `${prefix}embed.js`];
  commitFiles(state, files, {
    remove,
    purge,
    record: () => recordTakedown(db, id, `${addresses.base}${prefix}`),
  });
  return publicationStatus(db, id, actor, { addresses });
}

function publicationQueue(deps: Dependencies, writer: ReturnType<typeof publicationWriter>) {
  const { db, clock } = deps.accounts;
  function write<T>(work: (state: PublicationStore) => Promise<T>) {
    return writer.hold(async () => {
      const state = {
        db,
        now: clock.now(),
        storage: deps.storage,
        limits: deps.limits ?? defaultLimits,
      };
      try {
        await rollback(state);
        const result = await work(state);
        await recoverFiles(state, deps.logger);
        return result;
      } catch (error) {
        try {
          await rollback(state);
        } catch (cause) {
          throw new PublishRefusedError('publish_failed', undefined, { cause });
        }
        if (statusFor(error, { conditional: true })) throw error;
        throw new PublishRefusedError('publish_failed', undefined, { cause: error });
      }
    });
  }
  return write;
}

async function readRevision(deps: Dependencies, id: string, revision: number) {
  const chart = await deps.store.get(id, { assistant: false });
  if (!chart || chart.meta.deletedAt !== undefined) throw new ChartNotFoundError(id);
  if (chart.meta.revision !== revision)
    throw new StaleWriteError('This chart has changed.', chart.meta);
  return parseProject(chart.body);
}
