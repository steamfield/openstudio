/** Reads current member names and records chart authorship using member ids. */
import type { ChartMeta } from '@openstudio/library/types';
import { inTransaction, type SqlDatabase } from '../db/sqlite';

interface Author {
  chartId: string;
  createdAt: number | null;
  createdBy: string | null;
  createdName: string | null;
  updatedBy: string;
  updatedName: string | null;
  updatedAt: number;
}

/** Decorates metadata in one query, preserving absent attribution keys.
 * @throws Database errors when authors cannot be read.
 */
export function decorate(db: SqlDatabase, metas: ChartMeta[]): ChartMeta[] {
  if (!metas.length) return [];
  const rows = db
    .prepare<Author>(`
    SELECT a.*, creator.name AS createdName, editor.name AS updatedName
    FROM chart_author a
    LEFT JOIN user creator ON creator.id = a.createdBy
    LEFT JOIN user editor ON editor.id = a.updatedBy
  `)
    .all();
  const authors = new Map(rows.map((row) => [row.chartId, row]));
  return metas.map(({ createdBy: _created, updatedBy: _updated, ...meta }) => {
    let author = authors.get(meta.id);
    if (author?.createdAt != null && author.createdAt !== meta.createdAt) {
      inTransaction(db, () => {
        db.prepare('DELETE FROM chart_author WHERE chartId = ?').run(meta.id);
        db.prepare('DELETE FROM chart_assistant WHERE chartId = ?').run(meta.id);
      });
      author = undefined;
    }
    return {
      ...meta,
      ...(author?.createdBy == null
        ? {}
        : {
            createdBy: { id: author.createdBy, name: author.createdName },
          }),
      ...(author?.updatedAt === meta.updatedAt
        ? {
            updatedBy: { id: author.updatedBy, name: author.updatedName },
          }
        : {}),
    };
  });
}

/** Stores the editor and preserves the original creator for existing charts.
 * @throws Database errors when authorship cannot be written.
 */
export function recordAuthor(
  db: SqlDatabase,
  saved: ChartMeta,
  memberId: string,
  isNew: boolean,
): void {
  db.prepare(`
    INSERT INTO chart_author (chartId, createdBy, updatedBy, updatedAt, createdAt)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(chartId) DO UPDATE SET
      createdBy = CASE WHEN ? THEN excluded.createdBy ELSE chart_author.createdBy END,
      updatedBy = excluded.updatedBy, updatedAt = excluded.updatedAt, createdAt = excluded.createdAt
  `).run(saved.id, isNew ? memberId : null, memberId, saved.updatedAt, saved.createdAt, isNew);
  if (isNew) db.prepare('DELETE FROM chart_assistant WHERE chartId = ?').run(saved.id);
}
