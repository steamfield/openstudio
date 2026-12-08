/** Better Auth and our own writes share one SQLite handle; neither may fail or join the other. */
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { createAuth } from '../../../src/accounts/auth';
import { createInvite, listOpenInvites } from '../../../src/accounts/links';
import { createMember, listMembers, removeMember } from '../../../src/accounts/users';
import { migrate } from '../../../src/db/migrate';
import { MIGRATIONS } from '../../../src/db/migrations';

const handles: Database[] = [];
afterEach(() => {
  for (const db of handles.splice(0)) db.close();
});

const password = 'twelve words are enough';
/** Hashed once up front so the hasher resolves without leaving the microtask queue. */
const hashed = Bun.password.hashSync(password, { algorithm: 'argon2id' });

test('our transactions and writes succeed while Better Auth is creating a member', async () => {
  const db = new Database(':memory:', { strict: true });
  handles.push(db);
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  const auth = createAuth({
    database: db,
    secret: 'identity-tests-secret-at-least-32-characters',
    secure: false,
    origin: 'http://localhost:6170',
    passwords: {
      hash: async () => hashed,
      verify: async (value, hash) => value === password && hash === hashed,
    },
  });
  const ada = await createMember(auth, {
    name: 'Ada',
    email: 'ada@example.org',
    password,
    role: 'admin',
  });
  const bo = await createMember(auth, {
    name: 'Bo',
    email: 'bo@example.org',
    password,
    role: 'member',
  });

  const creating = createMember(auth, {
    name: 'Cy',
    email: 'cy@example.org',
    password,
    role: 'member',
  });
  // Wait until Cy's user row exists and the credential row does not: the middle of createUser.
  const deadline = Date.now() + 5_000;
  const between = () =>
    db
      .prepare<{ n: number }, [string]>('SELECT count(*) AS n FROM "user" WHERE "email" = ?')
      .get('cy@example.org')?.n === 1;
  // createUser runs entirely on microtasks here, so polling between them lands between its
  // two inserts.
  while (!between()) {
    if (Date.now() > deadline) throw new Error('createMember never inserted its user row');
    await Promise.resolve();
  }
  removeMember(db, bo.id, () => {});
  const clock = {
    now: () => 1_800_000_000_000,
    randomBytes: (n: number) => new Uint8Array(n).fill(7),
  };
  createInvite(db, { email: 'di@example.org', role: 'member', createdBy: ada.id }, clock);
  const cy = await creating;

  expect(listMembers(db).map((m) => m.email)).toEqual(['ada@example.org', 'cy@example.org']);
  expect(listOpenInvites(db, clock.now()).map((i) => i.email)).toEqual(['di@example.org']);
  expect(
    db
      .prepare<{ n: number }, [string]>('SELECT count(*) AS n FROM "account" WHERE "userId" = ?')
      .get(cy.id)?.n,
  ).toBe(1);
});
