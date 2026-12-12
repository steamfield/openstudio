/** Checks invite revocation and retained link rows when an admin loses access. */
import { expect, test } from 'bun:test';
import { createInvite, createReset, sha256Hex } from '../../../src/accounts/links';
import { changeRole, removeMember } from '../../../src/accounts/users';
import { addMember, PASSWORD } from '../../helpers/accounts';
import { expectPage, expectSignedIn, inviteHtml, pages, unusableHtml } from '../../pages/fixtures';

for (const action of ['removed', 'demoted']) {
  test(`a ${action} admin's unused invite cannot open or accept; other and used links remain`, async () => {
    const f = await pages();
    if (!f.admin) throw new Error('The fixture needs an admin.');
    const creator = await addMember(f.deps, {
      name: 'Bea',
      email: 'bea@example.org',
      role: 'admin',
    });
    const issued = createInvite(
      f.deps.db,
      { email: 'dana@example.org', role: 'admin', createdBy: creator.id },
      f.deps.clock,
    );
    const used = createInvite(
      f.deps.db,
      { email: 'used@example.org', role: 'member', createdBy: creator.id },
      f.deps.clock,
    );
    await expectSignedIn(
      f,
      await f.post(`/invite/${used.code}`, { name: 'Used', password: PASSWORD }),
      '/',
      { name: 'Used', email: 'used@example.org', role: 'member' },
    );
    const usedAt = f.deps.clock.now();
    const other = createInvite(
      f.deps.db,
      { email: 'other@example.org', role: 'member', createdBy: f.admin.id },
      f.deps.clock,
    );
    const reset = createReset(
      f.deps.db,
      { userId: f.admin.id, createdBy: creator.id },
      f.deps.clock,
    );
    const path = `/invite/${issued.code}`;
    await expectPage(
      await f.get(path),
      200,
      inviteHtml(issued.code, { role: 'admin', inviter: 'Bea' }),
    );
    if (action === 'removed') removeMember(f.deps.db, creator.id, f.deps.sessions.accessChanged);
    else
      changeRole(
        { db: f.deps.db, accessChanged: f.deps.sessions.accessChanged, now: f.deps.clock.now },
        creator.id,
        'member',
      );

    await expectPage(await f.get(path), 410, unusableHtml('invite'));
    await expectPage(
      await f.post(path, { name: 'Dana', password: PASSWORD }),
      410,
      unusableHtml('invite'),
    );
    expect(
      f.deps.db
        .prepare('SELECT id, name, email, role FROM "user" WHERE email = ?')
        .all('dana@example.org'),
    ).toEqual([]);
    const createdBy = action === 'removed' ? null : creator.id;
    const remaining = [
      { ...used.link, createdBy, usedAt, codeHash: sha256Hex(used.code) },
      { ...other.link, codeHash: sha256Hex(other.code) },
      { ...reset.link, createdBy, codeHash: sha256Hex(reset.code) },
    ].sort((a, b) => a.id.localeCompare(b.id, 'en'));
    expect(f.deps.db.prepare('SELECT * FROM "link" ORDER BY id').all()).toEqual(remaining);
    await expectPage(
      await f.get(`/invite/${other.code}`),
      200,
      inviteHtml(other.code, { email: 'other@example.org' }),
    );
  });
}
