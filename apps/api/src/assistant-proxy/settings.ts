/** Reads assistant views and applies administrator policy, credential and allowance changes. */
import { ProviderError } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import type { OrganizationAssistant, OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import type { AccountsDeps } from '../accounts/deps';
import { findMember, MemberNotFoundError } from '../accounts/users';
import { inTransaction, type SqlDatabase } from '../db/sqlite';
import type {
  AllowedModel,
  AssistantPolicyInput,
  AssistantSettings,
  ProviderKeyInfo,
} from '../schemas/assistant';
import {
  AssistantInputError,
  KeyUnreadableError,
  ProviderUnavailableError,
  providerText,
  throwIfRequestEnded,
} from './errors';
import type { Keyring } from './keyring';
import {
  type AllowedModelRow,
  readAllowedModels,
  readLimitOverrides,
  readPolicy,
  readProviderKeys,
  SETTING,
} from './store';
import { microsFromUsd, usdFromMicros } from './week';

function modelInfo(row: AllowedModelRow): AllowedModel {
  return {
    provider: row.provider,
    id: row.model,
    label: row.label,
    pricing: { input: row.inputPrice, output: row.outputPrice },
    contextLength: row.contextLength,
  };
}

/** Reads the member view without decrypting or exposing provider credentials.
 * @throws {Error} Propagates database failures and invalid stored policy.
 */
export function assistantConfig(db: SqlDatabase): OrganizationAssistant {
  const policy = readPolicy(db);
  const providers = new Set(readProviderKeys(db).map((key) => key.provider));
  const models = policy.enabled
    ? readAllowedModels(db)
        .filter((row) => providers.has(row.provider))
        .map(modelInfo)
    : [];
  const defaultModel = models.some(
    (model) =>
      model.provider === policy.defaultModel?.provider && model.id === policy.defaultModel.id,
  )
    ? policy.defaultModel
    : null;
  return {
    enabled: policy.enabled,
    models,
    defaultModel,
    sendRows: policy.sendRows,
    ownKeys: policy.ownKeys,
  };
}

/** Reads the administrator view and checks whether each stored key is readable.
 * @throws {Error} Propagates database, invalid stored policy and unexpected keyring failures.
 */
export async function assistantSettings(
  db: SqlDatabase,
  keyring: Keyring,
): Promise<AssistantSettings> {
  const policy = readPolicy(db);
  const keys = await Promise.all(
    readProviderKeys(db).map(async (row) => {
      let readable = true;
      try {
        await keyring.open(row.provider, row);
      } catch (error) {
        if (!(error instanceof KeyUnreadableError)) throw error;
        readable = false;
      }
      return { provider: row.provider, label: row.label, updatedAt: row.updatedAt, readable };
    }),
  );
  return {
    enabled: policy.enabled,
    sendRows: policy.sendRows,
    ownKeys: policy.ownKeys,
    defaultModel: policy.defaultModel,
    defaultWeeklyLimitUsd:
      policy.defaultWeeklyMicros === null ? null : usdFromMicros(policy.defaultWeeklyMicros),
    keys,
    models: readAllowedModels(db).map(modelInfo),
    limits: readLimitOverrides(db).map((row) => ({
      memberId: row.userId,
      weeklyUsd: row.weeklyMicros === null ? null : usdFromMicros(row.weeklyMicros),
    })),
  };
}

function checkLimit(value: number | null, field: 'weeklyUsd' | 'defaultWeeklyLimitUsd'): void {
  if (value === null) return;
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000)
    throw new AssistantInputError(field, 'Enter a weekly limit between $0 and $1,000,000.');
  if (value !== Math.round(value * 100) / 100)
    throw new AssistantInputError(
      field,
      'Use at most two decimal places for cents, such as 25.50.',
    );
}

function writeSetting(db: SqlDatabase, key: string, value: string | null): void {
  if (value === null) db.prepare('DELETE FROM setting WHERE key = ?').run(key);
  else
    db.prepare(
      'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ).run(key, value);
}

/** Validates and stores all five policy values atomically.
 * @throws {AssistantInputError} When the default model or weekly limit is invalid.
 * @throws {Error} Propagates database failures.
 */
export function setPolicy(db: SqlDatabase, input: AssistantPolicyInput): void {
  checkLimit(input.defaultWeeklyLimitUsd, 'defaultWeeklyLimitUsd');
  inTransaction(db, () => {
    if (
      input.defaultModel !== null &&
      !readAllowedModels(db).some(
        (row) =>
          row.provider === input.defaultModel?.provider && row.model === input.defaultModel.id,
      )
    )
      throw new AssistantInputError(
        'defaultModel',
        'Choose a default model from the allowed models.',
      );
    writeSetting(db, SETTING.enabled, input.enabled ? '1' : '0');
    writeSetting(db, SETTING.sendRows, input.sendRows ? '1' : '0');
    writeSetting(db, SETTING.ownKeys, input.ownKeys ? '1' : '0');
    writeSetting(
      db,
      SETTING.defaultModel,
      input.defaultModel === null ? null : JSON.stringify(input.defaultModel),
    );
    writeSetting(
      db,
      SETTING.defaultWeeklyMicros,
      input.defaultWeeklyLimitUsd === null
        ? null
        : String(microsFromUsd(input.defaultWeeklyLimitUsd)),
    );
  });
}

/** Checks a credential with its provider before encrypting and storing it.
 * @throws {AssistantInputError} When the key is blank, too long or refused by the provider.
 * @throws {ProviderUnavailableError} When the provider cannot check the key or the request ends.
 * @throws {Error} Propagates unexpected connection, encryption and database failures.
 */
export async function putProviderKey(
  deps: AccountsDeps,
  provider: OrganizationProvider,
  key: string,
  { by, signal }: { by: string; signal: AbortSignal },
): Promise<ProviderKeyInfo> {
  key = key.trim();
  if (!/^[\x21-\x7E]+$/.test(key) || key.length > 512)
    throw new AssistantInputError('key', 'Paste the whole API key.');
  try {
    await (await deps.assistant.connect(provider, key)).checkKey(signal);
  } catch (cause) {
    keyCheckFailure(provider, key, signal, cause);
  }
  const sealed = await deps.assistant.keyring.seal(provider, key);
  const label = key.length < 12 ? '••••' : `••••${key.slice(-4)}`;
  const updatedAt = deps.clock.now();
  deps.db
    .prepare(`INSERT INTO provider_key (provider, label, nonce, ciphertext, updatedAt, updatedBy)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(provider) DO UPDATE SET label = excluded.label,
    nonce = excluded.nonce, ciphertext = excluded.ciphertext, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy`)
    .run(provider, label, sealed.nonce, sealed.ciphertext, updatedAt, by);
  return { provider, label, updatedAt, readable: true };
}

/** Removes a provider credential while retaining its allowed models.
 * @throws {Error} Propagates database failures.
 */
export function deleteProviderKey(db: SqlDatabase, provider: OrganizationProvider): boolean {
  return db.prepare('DELETE FROM provider_key WHERE provider = ?').run(provider).changes > 0;
}

/** Replaces the ordered allowlist and clears a removed default model atomically.
 * @throws {AssistantInputError} When a provider and model pair is duplicated.
 * @throws {Error} Propagates database failures and invalid stored policy.
 */
export function replaceAllowedModels(db: SqlDatabase, models: AllowedModel[]): AllowedModel[] {
  const seen = new Set<string>();
  for (const model of models) {
    const pair = JSON.stringify([model.provider, model.id]);
    if (seen.has(pair)) throw new AssistantInputError('models', 'Each model can be listed once.');
    seen.add(pair);
  }
  return inTransaction(db, () => {
    db.run('DELETE FROM model_allow');
    const insert = db.prepare(
      `INSERT INTO model_allow (provider, model, label, inputPrice, outputPrice, contextLength, position) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    models.forEach((model, position) => {
      insert.run(
        model.provider,
        model.id,
        model.label,
        model.pricing.input,
        model.pricing.output,
        model.contextLength,
        position,
      );
    });
    const current = readPolicy(db).defaultModel;
    if (current && !seen.has(JSON.stringify([current.provider, current.id])))
      writeSetting(db, SETTING.defaultModel, null);
    return readAllowedModels(db).map(modelInfo);
  });
}

/** Stores a member override, including an explicit unlimited override.
 * @throws {MemberNotFoundError} When the member does not exist.
 * @throws {AssistantInputError} When the weekly limit is invalid.
 * @throws {Error} Propagates database failures.
 */
export function setMemberLimit(db: SqlDatabase, memberId: string, weeklyUsd: number | null): void {
  if (!findMember(db, memberId)) throw new MemberNotFoundError(memberId);
  checkLimit(weeklyUsd, 'weeklyUsd');
  db.prepare(
    'INSERT INTO assistant_limit (userId, weeklyMicros) VALUES (?, ?) ON CONFLICT(userId) DO UPDATE SET weeklyMicros = excluded.weeklyMicros',
  ).run(memberId, weeklyUsd === null ? null : microsFromUsd(weeklyUsd));
}

/** Removes an override so the workspace default applies again.
 * @throws {Error} Propagates database failures.
 */
export function clearMemberLimit(db: SqlDatabase, memberId: string): boolean {
  if (!findMember(db, memberId)) return false;
  return db.prepare('DELETE FROM assistant_limit WHERE userId = ?').run(memberId).changes > 0;
}

/** Maps expected provider failures and preserves unexpected failures and their causes.
 * @throws {AssistantInputError} When a provider refuses a submitted key.
 * @throws {ProviderUnavailableError} When a provider fails or the request ends.
 * @throws {Error} Propagates unexpected failures.
 */
function keyCheckFailure(
  provider: OrganizationProvider,
  key: string,
  signal: AbortSignal,
  cause: unknown,
): never {
  throwIfRequestEnded(provider, signal, cause);
  if (!(cause instanceof ProviderError)) throw cause;
  const label = PROVIDERS[provider].label;
  const message = providerText(provider, key, cause.message);
  const error =
    cause.kind === 'auth'
      ? new AssistantInputError(
          'key',
          `${label} refused this key: “${message}” Check that you copied all of it.`,
        )
      : new ProviderUnavailableError(provider, message);
  error.cause = cause;
  throw error;
}
