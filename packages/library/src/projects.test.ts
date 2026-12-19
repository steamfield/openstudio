/** The same catalogue rules apply before an archive, a file or a member can change filing. */
import { expect, it } from 'vitest';
import { ForbiddenError } from './errors';
import { createMemoryStore } from './memory-store';
import { ProjectError, type ProjectPatch } from './projects';

const owner = { person: { id: 'owner', name: 'Riley' }, admin: false };
const member = { person: { id: 'member', name: 'Dana' }, admin: false };

it('changes project details only for its creator or an admin', async () => {
  const { projects } = createMemoryStore();
  const saved = await projects.create({ name: 'Schools' }, owner);
  await expect(projects.update(saved.id, { note: 'New source' }, member)).rejects.toBeInstanceOf(
    ForbiddenError,
  );
  await expect(projects.remove(saved.id, member)).rejects.toBeInstanceOf(ForbiddenError);
  expect(await projects.list()).toEqual([{ ...saved, createdBy: owner.person, note: '' }]);
  await projects.update(saved.id, { note: 'Enrollment' }, owner);
  await projects.update(saved.id, { archived: true }, { ...member, admin: true });
  expect(await projects.list()).toEqual([
    { ...saved, createdBy: owner.person, note: 'Enrollment', archived: true },
  ]);
  await projects.remove(saved.id, owner);
  expect(await projects.list()).toEqual([]);
});

it('refuses malformed patches without retaining a partially applied rename', async () => {
  const { projects } = createMemoryStore();
  const saved = await projects.create({ name: 'Schools' });
  for (const change of [
    null,
    {},
    'name',
    { name: 5 },
    { name: 'Budget', note: null },
    { archived: 'yes' },
    { visibility: 'private' },
    { name: 'New', createdBy: member.person },
  ]) {
    await expect(projects.update(saved.id, change as ProjectPatch)).rejects.toBeInstanceOf(
      ProjectError,
    );
  }
  expect(await projects.list()).toEqual([saved]);
});

it('an admin undoing project removal preserves its maker and cannot delegate the receipt', async () => {
  const { projects } = createMemoryStore();
  const admin = { ...member, admin: true };
  const project = await projects.create({ name: 'Work' }, owner);
  const receipt = await projects.remove(project.id, admin);
  await expect(projects.restore(receipt, member)).rejects.toBeInstanceOf(ForbiddenError);
  expect(await projects.list()).toEqual([]);
  const conflict = await projects.create({ name: 'Work' });
  await expect(projects.restore(receipt, admin)).rejects.toBeInstanceOf(ProjectError);
  await projects.remove(conflict.id);
  expect(await projects.restore(receipt, admin)).toEqual(project);
  expect(await projects.update(project.id, { note: 'Mine' }, owner)).toEqual({
    ...project,
    note: 'Mine',
  });
});
