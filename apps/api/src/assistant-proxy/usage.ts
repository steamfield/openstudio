/** Adds daily usage and reads calendar-week reports with effective member limits. */
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import type { SqlDatabase } from '../db/sqlite';
import type { AssistantUsage, ModelUsage, WorkspaceAssistantUsage } from '../schemas/assistant';
import { weeklyLimit } from './store';
import { dayStart, microsFromUsd, usdFromMicros, WEEK_MS, weekResetsAt, weekStart } from './week';

/** Adds a usage event to its member, UTC day, provider and model bucket.
 * @throws {Error} Propagates database failures.
 */
export function recordUsage(
  db: SqlDatabase,
  entry: {
    userId: string;
    provider: OrganizationProvider;
    model: string;
    at: number;
    inputTokens: number;
    outputTokens: number;
    costMicros: number;
  },
): void {
  db.prepare(`INSERT INTO assistant_usage
    (userId, day, provider, model, inputTokens, outputTokens, costMicros, turns)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT (userId, day, provider, model) DO UPDATE SET
      inputTokens = inputTokens + excluded.inputTokens,
      outputTokens = outputTokens + excluded.outputTokens,
      costMicros = costMicros + excluded.costMicros,
      turns = turns + 1`).run(
    entry.userId,
    dayStart(entry.at),
    entry.provider,
    entry.model,
    entry.inputTokens,
    entry.outputTokens,
    entry.costMicros,
  );
}

/** Returns a member's spend within the UTC week containing the supplied time.
 * @throws {Error} Propagates database failures.
 */
export function weekSpendMicros(db: SqlDatabase, userId: string, now: number): number {
  return (
    db
      .prepare<{ spend: number }>(`SELECT COALESCE(SUM(costMicros), 0) AS spend
        FROM assistant_usage WHERE userId = ? AND day >= ? AND day < ?`)
      .get(userId, weekStart(now), weekResetsAt(now))?.spend ?? 0
  );
}

/** Reads model totals in spend order, breaking ties by model name and provider.
 * @throws {Error} Propagates database failures.
 */
function modelsFor(db: SqlDatabase, userId: string, start: number): ModelUsage[] {
  return db
    .prepare<Omit<ModelUsage, 'spentUsd'> & { costMicros: number }>(`SELECT provider, model,
      SUM(inputTokens) AS inputTokens, SUM(outputTokens) AS outputTokens,
      SUM(costMicros) AS costMicros, SUM(turns) AS turns
      FROM assistant_usage WHERE userId = ? AND day >= ? AND day < ?
      GROUP BY provider, model ORDER BY costMicros DESC, model, provider`)
    .all(userId, start, start + WEEK_MS)
    .map(({ costMicros, ...model }) => ({ ...model, spentUsd: usdFromMicros(costMicros) }));
}

/** Adds model totals without rounding dollar values for display. */
function totalsFor(models: ModelUsage[]) {
  const { costMicros, ...totals } = models.reduce(
    (total, model) => ({
      costMicros: total.costMicros + microsFromUsd(model.spentUsd),
      inputTokens: total.inputTokens + model.inputTokens,
      outputTokens: total.outputTokens + model.outputTokens,
      turns: total.turns + model.turns,
    }),
    { costMicros: 0, inputTokens: 0, outputTokens: 0, turns: 0 },
  );
  return { ...totals, spentUsd: usdFromMicros(costMicros) };
}

/** Reports this week's member usage with the current effective limit.
 * @throws {Error} Propagates database failures and invalid stored policy.
 */
export function memberUsage(db: SqlDatabase, userId: string, now: number): AssistantUsage {
  const start = weekStart(now);
  const models = modelsFor(db, userId, start);
  const limit = weeklyLimit(db, userId).micros;
  return {
    weekStart: start,
    resetsAt: start + WEEK_MS,
    ...totalsFor(models),
    limitUsd: limit === null ? null : usdFromMicros(limit),
    models,
  };
}

/** Reports every current member and former members with spend in the requested week.
 * @throws {Error} Propagates database failures and invalid stored policy.
 */
export function workspaceUsage(db: SqlDatabase, start: number): WorkspaceAssistantUsage {
  const people = db
    .prepare<{ id: string; name: string; current: number }>(`SELECT id, name, 1 AS current FROM user
      UNION ALL SELECT userId AS id, 'Former member' AS name, 0 AS current
      FROM assistant_usage WHERE day >= ? AND day < ? AND userId NOT IN (SELECT id FROM user)
      GROUP BY userId HAVING SUM(costMicros) > 0`)
    .all(start, start + WEEK_MS);
  const members = people.map((person) => {
    const models = modelsFor(db, person.id, start);
    const limit: ReturnType<typeof weeklyLimit> = person.current
      ? weeklyLimit(db, person.id)
      : { micros: null, source: 'default' };
    return {
      memberId: person.id,
      name: person.name,
      current: Boolean(person.current),
      limitUsd: limit.micros === null ? null : usdFromMicros(limit.micros),
      limitSource: limit.source,
      ...totalsFor(models),
      models,
    };
  });
  return {
    weekStart: start,
    resetsAt: start + WEEK_MS,
    members: members.sort(
      (a, b) =>
        b.spentUsd - a.spentUsd ||
        a.name.localeCompare(b.name) ||
        a.memberId.localeCompare(b.memberId),
    ),
  };
}
