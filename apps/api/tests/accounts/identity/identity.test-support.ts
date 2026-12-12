/** Real identity services shared by member, setup and session contracts. */
import { Database } from 'bun:sqlite';
import { onTestFinished, setSystemTime } from 'bun:test';
import { createAuth } from '../../../src/accounts/auth';
import { createBackoff } from '../../../src/accounts/backoff';
import { createSessions } from '../../../src/accounts/sessions';
import { migrate } from '../../../src/db/migrate';
import { MIGRATIONS } from '../../../src/db/migrations';
/** A valid password used by the real Argon2id hasher. */
export const password = 'twelve words are enough';
/** The server secret used to check the complete CSRF derivation. */
export const secret = 'identity-tests-secret-at-least-32-characters';

/** Opens an isolated migrated database and the services a server shares.
 * @throws Database errors when the fixture cannot be initialized.
 */
export function identityFixture(secure = false, systemTime = false) {
  const db = new Database(':memory:', { strict: true });
  onTestFinished(() => db.close());
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  const auth = createAuth({
    database: db,
    secret,
    secure,
    origin: secure ? 'https://studio.example.org' : 'http://localhost:6170',
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
  });
  let now = Date.now();
  const readTime = () => (systemTime ? Date.now() : now);
  const backoff = createBackoff(readTime);
  const sessions = createSessions({ auth, db, backoff, secret, now: readTime });
  return {
    db,
    auth,
    backoff,
    sessions,
    now: readTime,
    advance: (ms: number) => {
      if (systemTime) setSystemTime(Date.now() + ms);
      else now += ms;
    },
  };
}
