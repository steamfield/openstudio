/** Filing must have the same effects in browsers, folders and authenticated requests. */
import { ChartNotFoundError } from '../src/errors';
import { EXAMPLES_ID, ProjectError } from '../src/projects';
import type { ChartStore } from '../src/types';
import { chartFixture } from './chart-fixtures';

/** Runs project lifecycle and chart history invariants through a real adapter. */
export function describeProjectStore(
  api: {
    describe: (name: string, run: () => void) => unknown;
    it: (name: string, run: () => Promise<void>) => unknown;
    expect: (value: unknown) => {
      toEqual(expected: unknown): unknown;
      rejects: {
        toBeInstanceOf(expected: typeof ProjectError | typeof ChartNotFoundError): unknown;
        toMatchObject(expected: object): unknown;
      };
    };
  },
  make: () => ChartStore | Promise<ChartStore>,
) {
  const { describe, it, expect } = api;
  describe('project catalogue', () => {
    it('keeps trimmed projects in alphabetical order after renaming and archiving', async () => {
      const { projects } = await make();
      const a = await projects.create({ name: ' Texas schools ', note: ' Runs Sunday. ' });
      const b = await projects.create({ name: 'Health' });
      expect(await projects.list()).toEqual([
        { ...b, name: 'Health', note: '', archived: false, visibility: 'workspace' },
        {
          ...a,
          name: 'Texas schools',
          note: 'Runs Sunday.',
          archived: false,
          visibility: 'workspace',
        },
      ]);
      await projects.update(a.id, { name: ' Budgets ', note: '', archived: true });
      expect(await projects.list()).toEqual([
        { ...a, name: 'Budgets', note: '', archived: true },
        b,
      ]);
    });
    it('undo restores project identity and refuses expired or replayed receipts', async () => {
      const { projects } = await make();
      const original = await projects.create({ name: 'Transit', note: 'Ridership' });
      const receipt = await projects.remove(original.id);
      await expect(projects.restore('gone')).rejects.toBeInstanceOf(ProjectError);
      expect(await projects.restore(receipt)).toEqual(original);
      expect(await projects.list()).toEqual([original]);
      await projects.remove(original.id);
      await expect(projects.restore(receipt)).rejects.toBeInstanceOf(ProjectError);
      expect(await projects.list()).toEqual([]);
    });
    it('refuses duplicate names on create and rename without changing other fields', async () => {
      const { projects } = await make();
      const a = await projects.create({ name: 'Health' });
      const b = await projects.create({ name: 'Jobs' });
      const duplicate = { message: 'A project named Health already exists.' };
      await expect(projects.create({ name: ' health ' })).rejects.toMatchObject(duplicate);
      await expect(projects.update(b.id, { name: 'Health', note: 'Lost' })).rejects.toMatchObject(
        duplicate,
      );
      expect(await projects.list()).toEqual([a, b]);
    });
    it('refuses blank and multi-line names and notes without adding a project', async () => {
      const { projects } = await make();
      for (const input of [
        { name: ' ' },
        { name: 'Run\nSunday' },
        { name: 'Jobs', note: 'a\nb' },
        { name: 'a'.repeat(121) },
        { name: 'Jobs', note: 'a'.repeat(501) },
      ])
        await expect(projects.create(input)).rejects.toBeInstanceOf(ProjectError);
      expect(await projects.list()).toEqual([]);
    });
    it('moves without editing and preserves current filing when a stale tab saves', async () => {
      const store = await make();
      const record = chartFixture();
      const meta = await store.put(record);
      const before = await store.get(meta.id);
      const project = await store.projects.create({ name: 'Schools' });
      await store.projects.move(meta.id, project.id);
      const filed = { ...meta, projectId: project.id };
      expect([await store.list(), await store.getMeta(meta.id), await store.get(meta.id)]).toEqual([
        [filed],
        filed,
        { ...before, meta: filed },
      ]);
      const saved = await store.put(record, { expectedRevision: meta.revision });
      expect([saved.projectId, saved.revision, await store.getMeta(meta.id)]).toEqual([
        project.id,
        meta.revision + 1,
        saved,
      ]);
      await store.projects.move(meta.id, null);
      const unfiled = await store.put(
        { ...record, meta: saved },
        { expectedRevision: saved.revision },
      );
      expect([unfiled.projectId, (await store.get(meta.id))?.meta.projectId]).toEqual([
        undefined,
        undefined,
      ]);
    });
    it('rejects missing or archived destinations and missing charts', async () => {
      const store = await make();
      const meta = await store.put(chartFixture());
      const p = await store.projects.create({ name: 'Transit' });
      await store.projects.update(p.id, { archived: true });
      await expect(store.projects.move(meta.id, p.id)).rejects.toBeInstanceOf(ProjectError);
      await expect(store.projects.move(meta.id, 'gone')).rejects.toBeInstanceOf(ProjectError);
      await expect(store.projects.move('gone', null)).rejects.toBeInstanceOf(ChartNotFoundError);
      expect(await store.list()).toEqual([meta]);
      await store.projects.update(p.id, { archived: false });
      await store.projects.move(meta.id, p.id);
      expect(await store.list()).toEqual([{ ...meta, projectId: p.id }]);
    });
    it('undo may return a chart to its previous archived project only while its filing still matches', async () => {
      const store = await make();
      const a = await store.put(chartFixture('a'));
      const b = await store.put(chartFixture('b'));
      const first = await store.projects.create({ name: 'First' });
      const next = await store.projects.create({ name: 'Next' });
      await store.projects.move(a.id, first.id);
      await store.projects.move(a.id, next.id);
      const archived = await store.projects.update(first.id, { archived: true });
      await expect(store.projects.move(a.id, first.id, null)).rejects.toBeInstanceOf(ProjectError);
      await expect(store.projects.move(b.id, first.id, null)).rejects.toBeInstanceOf(ProjectError);
      await store.projects.move(a.id, first.id, next.id);
      expect([
        await store.getMeta(a.id),
        await store.getMeta(b.id),
        await store.projects.list(),
      ]).toEqual([{ ...a, projectId: first.id }, b, [archived, next]]);
      const receipt = await store.projects.remove(first.id);
      await store.projects.restore(receipt);
      await store.projects.move(a.id, first.id, null);
      expect(await store.getMeta(a.id)).toEqual({ ...a, projectId: first.id });
    });
    it('restores filing unless the project was removed while the chart was in Trash', async () => {
      const store = await make();
      const meta = await store.put(chartFixture());
      const p = await store.projects.create({ name: 'Transit' });
      await store.projects.move(meta.id, p.id);
      await store.delete(meta.id, 50);
      await store.restore(meta.id);
      expect(await store.list()).toEqual([
        { ...meta, projectId: p.id, revision: meta.revision + 2 },
      ]);
      await store.delete(meta.id, 60);
      await store.projects.remove(p.id);
      await store.restore(meta.id);
      expect([await store.projects.list(), await store.list()]).toEqual([
        [],
        [{ ...meta, revision: meta.revision + 4 }],
      ]);
    });
    it('permanently removes only confirmed examples and never reuses their filing', async () => {
      const store = await make();
      const a = await store.put(chartFixture('a'));
      const b = await store.put(chartFixture('b'));
      await store.projects.move(a.id, EXAMPLES_ID);
      expect(await store.getMeta(a.id)).toEqual({ ...a, projectId: EXAMPLES_ID });
      await store.delete(a.id, 10);
      await store.delete(b.id, 10);
      await store.purge(20, { only: [a.id] });
      expect([await store.get(a.id), await store.list({ includeDeleted: true })]).toEqual([
        null,
        [{ ...b, revision: b.revision + 1, deletedAt: 10 }],
      ]);
      const replacement = await store.put(chartFixture('a'));
      expect([replacement.projectId, await store.list()]).toEqual([undefined, [replacement]]);
    });
  });
}
