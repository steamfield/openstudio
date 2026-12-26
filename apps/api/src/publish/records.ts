/** SQLite owns the publication pointer. Saving or filing a chart never changes this state. */
import type { PublishedVersion } from '@openstudio/core/published-folder';
import type { PublicationSummary, PublishStatus } from '@openstudio/library/publishing';
import { StaleVersionError } from '@openstudio/library/publishing';
import type { LinkClock } from '../accounts/links';
import type { Member } from '../accounts/types';
import type { SqlDatabase } from '../db/sqlite';
import { type ReaderAddresses, readerBase } from './addresses';
import { sizeOf } from './inventory';

type Row = Omit<PublicationSummary, 'published' | 'noindex' | 'url'> & {
  publicId: string;
  published: number;
  noindex: number;
  url: string;
  height: number;
  heightChanged: number;
  snippets: string | null;
};
type Edition = { runtime: string; version: number; createdAt: number; keys: string };
export const retainedVersions = 20;

/** The absence of a setting keeps publishing available to ordinary accounts installs. */
export function publishingEnabled(db: SqlDatabase) {
  return (
    db.prepare<{ value: string }>("SELECT value FROM setting WHERE key='publish.enabled'").get()
      ?.value !== '0'
  );
}

/** Pause or resume new editions without taking public pages down. */
export function setPublishingEnabled(db: SqlDatabase, enabled: boolean) {
  db.prepare("INSERT OR REPLACE INTO setting(key,value) VALUES ('publish.enabled',?)").run(
    enabled ? '1' : '0',
  );
}

/** The latest publication pointer, including any previous takedown. */
export function publication(db: SqlDatabase, id: string) {
  return db.prepare<Row>('SELECT * FROM chart_publish WHERE chartId=?').get(id);
}

/** Retained editions, newest first. */
export function editions(db: SqlDatabase, id: string) {
  return db
    .prepare<Edition>(
      'SELECT runtime,version,createdAt,keys FROM chart_publish_version WHERE chartId=? ORDER BY version DESC',
    )
    .all(id);
}

/** Object keys belonging exclusively to these editions. */
export function editionKeys(rows: Edition[]): string[] {
  return rows.flatMap((row) => JSON.parse(row.keys) as string[]);
}

function summary(db: SqlDatabase, row: Row, addresses: ReaderAddresses): PublicationSummary {
  const { chartId, version, fingerprint, publishedBy, publisher, publishedAt, title } = row;
  const folder = `c/${row.publicId}/`;
  const base = readerBase(db, `${folder}index.html`, addresses);
  return {
    chartId,
    version,
    fingerprint,
    publishedBy,
    publisher,
    publishedAt,
    title,
    // An earlier bucket's address is only known from when the chart was published.
    url: base ? `${base}${folder}` : row.url,
    published: !!row.published,
    noindex: !!row.noindex,
  };
}

/** Include missing chart files so an admin can still take their publications down. */
export function publishedCharts(db: SqlDatabase, addresses: ReaderAddresses) {
  return db
    .prepare<Row>(
      'SELECT * FROM chart_publish WHERE published=1 ORDER BY publishedAt DESC, chartId',
    )
    .all()
    .map((row) => summary(db, row, addresses));
}

/** Rewrite only generated attributes. Titles and alt text may themselves contain the old URL. */
function snippets(row: Row, url: string) {
  if (!row.snippets) return null;
  const codes: NonNullable<PublishStatus['snippets']> = JSON.parse(row.snippets);
  if (url === row.url) return codes;
  const move = (code: string) =>
    code.replace(/( (?:data-openstudio|src|href)=")([^"]*)"/g, (original, attribute, value) =>
      value.startsWith(row.url) ? `${attribute}${url}${value.slice(row.url.length)}"` : original,
    );
  return {
    responsive: move(codes.responsive),
    iframe: move(codes.iframe),
    image: move(codes.image),
  };
}

/** Reader links and action permissions for this chart and member. */
export function publicationStatus(
  db: SqlDatabase,
  chartId: string,
  actor: Member,
  { addresses, fingerprint }: { addresses: ReaderAddresses; fingerprint?: string },
): PublishStatus {
  const row = publication(db, chartId);
  const initial: PublicationSummary = {
    chartId,
    version: 0,
    published: false,
    publishedBy: null,
    publisher: null,
    publishedAt: null,
    title: '',
    url: null,
    fingerprint: null,
    noindex: false,
  };
  const current = row ? summary(db, row, addresses) : initial;
  return {
    ...current,
    enabled: publishingEnabled(db),
    canUnpublish: !!row?.published && (actor.role === 'admin' || actor.id === row.publishedBy),
    changed: !!row?.published && fingerprint !== undefined && row.fingerprint !== fingerprint,
    heightChanged: !!row?.heightChanged,
    snippets: row && current.url ? snippets(row, current.url) : null,
    versions: row
      ? editions(db, chartId).map(({ version, createdAt }) => {
          const folder = `c/${row.publicId}/v/${version}/`;
          const base = readerBase(db, `${folder}index.html`, addresses);
          return { version, createdAt, url: base ? base + folder : `${current.url}v/${version}/` };
        })
      : [],
  };
}

/** Public ids are independent of author-controlled filenames. */
export function newPublicId(db: SqlDatabase, clock: LinkClock) {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  for (let attempt = 0; attempt < 10; attempt++) {
    const id = Array.from(clock.randomBytes(10), (byte) => alphabet[byte % 58]).join('');
    if (!db.prepare('SELECT 1 FROM chart_publish WHERE publicId=?').get(id)) return id;
  }
  throw new Error('Could not allocate a unique public id.');
}

interface EditionInput {
  chartId: string;
  publicId: string;
  version: number;
  now: number;
  runtime: string;
  actor: Member;
  noindex: boolean;
  fingerprint: string;
  built: PublishedVersion;
}

/** Caller commits this with the file inventory after the stable page is ready.
 * @throws {StaleVersionError} If another edition won the conditional write.
 */
export function recordEdition(db: SqlDatabase, input: EditionInput) {
  const { chartId, publicId, version, actor, noindex, fingerprint, now, built, runtime } = input;
  const updated = db
    .prepare(`INSERT INTO chart_publish
 (chartId,publicId,version,published,fingerprint,publishedBy,publisher,publishedAt,title,url,noindex,height,heightChanged,snippets)
 VALUES(?,?,?,1,?,?,?,?,?,?,?,?,0,?)
 ON CONFLICT(chartId) DO UPDATE SET version=excluded.version,published=1,
 fingerprint=excluded.fingerprint,publishedBy=excluded.publishedBy,publisher=excluded.publisher,
 publishedAt=excluded.publishedAt,title=excluded.title,url=excluded.url,noindex=excluded.noindex,
 heightChanged=chart_publish.height!=excluded.height,height=excluded.height,snippets=excluded.snippets
 WHERE chart_publish.version=excluded.version-1 AND chart_publish.publicId=excluded.publicId`)
    .run(
      chartId,
      publicId,
      version,
      fingerprint,
      actor.id,
      actor.name,
      now,
      built.title,
      built.url,
      Number(noindex),
      built.height,
      JSON.stringify(built.snippets),
    );
  if (!updated.changes) throw new StaleVersionError(publication(db, chartId)?.version ?? 0);
  const objects = built.files.filter((file) => file.cache === 'version');
  db.prepare('INSERT INTO chart_publish_version VALUES (?,?,?,?,?,?)').run(
    chartId,
    version,
    runtime,
    now,
    JSON.stringify(objects.map((file) => file.key)),
    objects.reduce((sum, file) => sum + sizeOf(file), 0),
  );
  db.prepare('DELETE FROM chart_publish_version WHERE chartId=? AND version<=?').run(
    chartId,
    version - retainedVersions,
  );
}

/** Takedown retains the address and counter so old URLs never get reused for different content. */
export function recordTakedown(db: SqlDatabase, id: string) {
  db.prepare(
    'UPDATE chart_publish SET published=0,fingerprint=NULL,snippets=NULL,heightChanged=0 WHERE chartId=?',
  ).run(id);
  db.prepare('DELETE FROM chart_publish_version WHERE chartId=?').run(id);
}
