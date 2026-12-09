/** Seeds historical usage with the shipped allowlist prices, writer and UTC week rule.
 * @throws Error for malformed entries, a disallowed model or database failures.
 */
import { Database } from 'bun:sqlite';
import { ORGANIZATION_PROVIDERS } from '@openstudio/assistant/proxy-wire';
import { z } from 'zod';
import { readAllowedModel } from '../../src/assistant-proxy/store';
import { recordUsage } from '../../src/assistant-proxy/usage';
import { DAY_MS, turnCostMicros, WEEK_MS, weekStart } from '../../src/assistant-proxy/week';

const entries = z
  .array(
    z.strictObject({
      userId: z.string().min(1),
      provider: z.enum(ORGANIZATION_PROVIDERS),
      model: z.string().min(1),
      weeksAgo: z.number().int().nonnegative(),
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
    }),
  )
  .parse(JSON.parse(Bun.argv[3] ?? 'null'));
const path = Bun.argv[2];
if (!path) throw new Error('Pass a server.db path and usage entries.');
const db = new Database(path, { readwrite: true, strict: true });
db.run('PRAGMA busy_timeout = 5000');
try {
  db.transaction(() => {
    for (const entry of entries) {
      const price = readAllowedModel(db, entry.provider, entry.model);
      if (!price) throw new Error(`${entry.provider}/${entry.model} is not an allowed model.`);
      recordUsage(db, {
        ...entry,
        at: weekStart(Date.now()) - entry.weeksAgo * WEEK_MS + DAY_MS,
        costMicros: turnCostMicros(entry, price),
      });
    }
  })();
} finally {
  db.close();
}
