/** Reads organization assistant settings, encrypted credentials and member limit overrides. */

import { z } from '@hono/zod-openapi';
import {
  ORGANIZATION_PROVIDERS,
  type OrganizationProvider,
} from '@openstudio/assistant/proxy-wire';
import type { SqlDatabase } from '../db/sqlite';
import type { SealedKey } from './keyring';

/** Persistent assistant policy setting names. */
export const SETTING = {
  enabled: 'assistant.enabled',
  sendRows: 'assistant.sendRows',
  ownKeys: 'assistant.ownKeys',
  defaultModel: 'assistant.defaultModel',
  defaultWeeklyMicros: 'assistant.defaultWeeklyMicros',
} as const;
/** Stored policy with defaults for settings that have no row. */
export interface AssistantPolicy {
  enabled: boolean;
  sendRows: boolean;
  ownKeys: boolean;
  defaultModel: { provider: OrganizationProvider; id: string } | null;
  defaultWeeklyMicros: number | null;
}
/** A model row with storage prices and list position. */
export interface AllowedModelRow {
  provider: OrganizationProvider;
  model: string;
  label: string;
  inputPrice: number;
  outputPrice: number;
  contextLength: number | null;
  position: number;
}
/** An encrypted credential row with safe metadata. */
export interface ProviderKeyRow extends SealedKey {
  provider: OrganizationProvider;
  label: string;
  updatedAt: number;
  updatedBy: string | null;
}
/** A member's explicit limit override, including unlimited overrides. */
export interface LimitOverrideRow {
  userId: string;
  weeklyMicros: number | null;
}

const model = z.strictObject({
  provider: z.enum(ORGANIZATION_PROVIDERS),
  id: z.string().min(1).max(200),
});
function setting(db: SqlDatabase, key: string): string | null {
  return (
    db.prepare<{ value: string }>('SELECT value FROM setting WHERE key = ?').get(key)?.value ?? null
  );
}

/** Reads the policy, using defaults only for absent settings.
 * @throws {SyntaxError} If a stored default model is not JSON.
 * @throws {z.ZodError} If a stored default model has an invalid shape.
 * @throws {Error} Propagates database failures or an invalid stored limit.
 */
export function readPolicy(db: SqlDatabase): AssistantPolicy {
  const storedModel = setting(db, SETTING.defaultModel);
  const limit = setting(db, SETTING.defaultWeeklyMicros);
  const micros = limit === null ? null : Number(limit);
  if (micros !== null && (!/^\d+$/.test(limit ?? '') || !Number.isSafeInteger(micros))) {
    throw new Error('The stored assistant weekly limit is invalid.');
  }
  return {
    enabled: setting(db, SETTING.enabled) === '1',
    sendRows: setting(db, SETTING.sendRows) !== '0',
    ownKeys: setting(db, SETTING.ownKeys) !== '0',
    defaultModel: storedModel === null ? null : model.nullable().parse(JSON.parse(storedModel)),
    defaultWeeklyMicros: micros,
  };
}
/** Reads allowed models in administrator-specified order.
 * @throws {Error} Propagates database failures.
 */
export function readAllowedModels(db: SqlDatabase): AllowedModelRow[] {
  return db.prepare<AllowedModelRow>('SELECT * FROM model_allow ORDER BY position').all();
}
/** Reads a model's configured prices, or null if it is not allowed.
 * @throws {Error} Propagates database failures.
 */
export function readAllowedModel(
  db: SqlDatabase,
  provider: OrganizationProvider,
  model: string,
): AllowedModelRow | null {
  return db
    .prepare<AllowedModelRow>('SELECT * FROM model_allow WHERE provider = ? AND model = ?')
    .get(provider, model);
}
/** Reads encrypted provider keys without decrypting them.
 * @throws {Error} Propagates database failures.
 */
export function readProviderKeys(db: SqlDatabase): ProviderKeyRow[] {
  return db.prepare<ProviderKeyRow>('SELECT * FROM provider_key ORDER BY provider').all();
}
/** Reads one encrypted provider key, or null when none has been stored.
 * @throws {Error} Propagates database failures.
 */
export function readProviderKey(
  db: SqlDatabase,
  provider: OrganizationProvider,
): ProviderKeyRow | null {
  return db.prepare<ProviderKeyRow>('SELECT * FROM provider_key WHERE provider = ?').get(provider);
}
/** Reads explicit member limits, including unlimited overrides.
 * @throws {Error} Propagates database failures.
 */
export function readLimitOverrides(db: SqlDatabase): LimitOverrideRow[] {
  return db.prepare<LimitOverrideRow>('SELECT * FROM assistant_limit ORDER BY userId').all();
}
/** Resolves a member override before the workspace default.
 * @throws {Error} Propagates database failures and invalid stored policy.
 */
export function weeklyLimit(
  db: SqlDatabase,
  userId: string,
): { micros: number | null; source: 'member' | 'default' } {
  const row = db
    .prepare<LimitOverrideRow>('SELECT * FROM assistant_limit WHERE userId = ?')
    .get(userId);
  return row
    ? { micros: row.weeklyMicros, source: 'member' }
    : { micros: readPolicy(db).defaultWeeklyMicros, source: 'default' };
}
