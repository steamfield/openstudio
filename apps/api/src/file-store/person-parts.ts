/** Which parts of a chart a person set since an agent last saved it. */
import { constants } from 'node:fs';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { type ChartPart, changedParts, isChartPart } from '@openstudio/core/changed-parts';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import type { ChartMeta, ChartRecord } from '@openstudio/library/types';
import type { Logger } from '../logging';
import type { FileStoreFs } from './file-store';
import { atomicWrite, hasCode, remove } from './io';

/** A part a person set, and when the store first saw it differ from what the agent left. */
export interface PersonPart {
  part: ChartPart;
  /** Milliseconds since the epoch. */
  at: number;
  /** The chart's revision at that time. */
  revision: number;
}

/**
 * What is known about a person's work on a chart. `none` means no agent has saved it, so nothing
 * is protected. `unreadable` means the record is damaged, so nobody can say.
 */
export type PersonParts =
  { status: 'none' } | { status: 'known'; parts: PersonPart[] } | { status: 'unreadable' };

/** The furthest a JavaScript date reaches either way. A time past it can't be shown. */
const MAX_TIME_MS = 8.64e15;

const stamps = z.record(
  z.string(),
  z.object({
    at: z.number().min(-MAX_TIME_MS).max(MAX_TIME_MS),
    revision: z.number().int().positive(),
  }),
);
const recordSchema = z.object({ agentSave: z.string(), held: stamps, seen: stamps });
type PartsRecord = z.infer<typeof recordSchema>;
type Stamps = PartsRecord['seen'];

/** A newer writer may understand names this build cannot compare or show. */
function differences(record: PartsRecord, project: StudioProject, meta: ChartMeta): Stamps {
  const seen = Object.fromEntries(
    Object.entries(record.seen).filter(([name]) => !isChartPart(name)),
  );
  for (const part of changedParts(parseProject(record.agentSave), project)) {
    seen[part] = record.seen[part] ?? { at: meta.updatedAt, revision: meta.revision };
  }
  return seen;
}

function sameParts(before: Stamps, after: Stamps): boolean {
  const names = Object.keys(before);
  return (
    names.length === Object.keys(after).length && names.every((name) => Object.hasOwn(after, name))
  );
}

function knownParts(held: Stamps, seen: Stamps): PersonParts {
  const parts: PersonPart[] = [];
  for (const [part, stamp] of Object.entries({ ...seen, ...held })) {
    if (isChartPart(part)) parts.push({ part, ...stamp });
  }
  return { status: 'known', parts };
}

/** The choices still in effect just before the save, except those the agent replaced. */
function remaining(record: PartsRecord, previous: ChartRecord, saved: string): Stamps {
  const before = parseProject(previous.body);
  const held = { ...differences(record, before, previous.meta), ...record.held };
  for (const part of changedParts(before, parseProject(saved))) delete held[part];
  return held;
}

function diagnostics(id: string, error: unknown) {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  return {
    id,
    errorClass: error instanceof Error ? error.constructor.name : typeof error,
    causeCode: cause instanceof Error && 'code' in cause ? cause.code : undefined,
  };
}

/** Reads and replaces a chart's private record inside the file store's per-chart queue. */
export class PersonPartsFile {
  private readonly directory: string;
  private readonly warned = new Set<string>();

  constructor(
    private readonly folder: string,
    private readonly fs: FileStoreFs,
    private readonly logger: Logger,
  ) {
    this.directory = join(folder, '.openstudio/person-parts');
  }

  private path(id: string): string {
    return join(this.directory, `${id}.json`);
  }

  /** A checkout can leave a record behind and bring back a chart differing only in case. */
  private async fileNameMatches(id: string): Promise<boolean> {
    const expected = `${id}.json`;
    const names = await this.fs.readdir(this.directory);
    return (
      names.includes(expected) ||
      !names.some((name) => name.toLowerCase() === expected.toLowerCase())
    );
  }

  private async read(id: string): Promise<PartsRecord | null> {
    try {
      const text = await this.fs.readFile(this.path(id), {
        encoding: 'utf8',
        flag: constants.O_RDONLY | constants.O_NOFOLLOW,
      });
      if (!(await this.fileNameMatches(id))) return null;
      return recordSchema.parse(JSON.parse(text));
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw error;
      this.warned.delete(id);
      return null;
    }
  }

  private unreadable(id: string, error: unknown): PersonParts {
    if (!this.warned.has(id)) {
      this.logger.warn(diagnostics(id, error), 'Could not read the record of personal edits.');
      this.warned.add(id);
    }
    return { status: 'unreadable' };
  }

  private async write(id: string, record: PartsRecord): Promise<void> {
    try {
      await this.fs.mkdir(this.directory, { recursive: true });
      if (!(await this.fileNameMatches(id)))
        throw new Error('A record with different capitalization exists.');
      await atomicWrite(this.folder, this.path(id), JSON.stringify(record), this.fs);
      this.warned.delete(id);
    } catch (error) {
      // The chart is already committed. A failed save reply would invite a duplicate edit.
      this.logger.warn(diagnostics(id, error), 'Could not save the record of personal edits.');
    }
  }

  /** Dates new differences and drops undone ones, leaving held choices at their first time. */
  async observe(meta: ChartMeta, body: string | null, persist = true): Promise<PersonParts> {
    const { id } = meta;
    try {
      const record = await this.read(id);
      if (!record) return { status: 'none' };
      if (body === null || meta.status !== 'ok') return { status: 'unreadable' };
      const seen = differences(record, parseProject(body), meta);
      this.warned.delete(id);
      if (persist && !sameParts(record.seen, seen)) await this.write(id, { ...record, seen });
      return knownParts(record.held, seen);
    } catch (error) {
      return this.unreadable(id, error);
    }
  }

  /** Starts a fresh comparison at the committed agent save, even after a damaged record. */
  async agentSaved(id: string, body: string, previous: ChartRecord | null): Promise<void> {
    let held: Stamps = {};
    try {
      const record = await this.read(id);
      if (record && previous !== null) held = remaining(record, previous, body);
    } catch (error) {
      this.unreadable(id, error);
    }
    await this.write(id, { agentSave: body, held, seen: {} });
  }

  /**
   * Removes the record when its chart is permanently removed.
   * @throws Filesystem errors when the record cannot be removed.
   */
  async purge(id: string): Promise<void> {
    try {
      if (await this.fileNameMatches(id)) await remove(this.path(id), this.fs);
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw error;
    }
    this.warned.delete(id);
  }
}
