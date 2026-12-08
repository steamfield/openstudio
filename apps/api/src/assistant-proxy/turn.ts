/** Checks organization policy and allowance before connecting a model turn. */
import { type ModelClient, ProviderError } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import type { AccountsDeps } from '../accounts/deps';
import type { Member } from '../accounts/types';
import { BadRequestError } from '../errors';
import type { TurnBody } from '../schemas/assistant';
import { AssistantOffError, ModelNotAllowedError, OverLimitError } from './errors';
import {
  type AllowedModelRow,
  readAllowedModel,
  readPolicy,
  readProviderKey,
  weeklyLimit,
} from './store';
import { weekSpendMicros } from './usage';
import { weekResetsAt } from './week';

/** An admitted provider client and the allowlist prices captured for this turn. */
export type PreparedTurn = { client: ModelClient; price: AllowedModelRow };

/** Admits a turn in policy order before decrypting the key or constructing its client.
 * @throws {AssistantOffError} If policy is off or the provider has no stored key.
 * @throws {ModelNotAllowedError} If the model is outside the allowlist.
 * @throws {BadRequestError} If any message belongs to another provider.
 * @throws {OverLimitError} If the member has reached their weekly limit.
 * @throws {KeyUnreadableError} If the stored key cannot be decrypted.
 * @throws {Error} Propagates database, policy and provider construction failures.
 */
export async function prepareTurn(
  deps: AccountsDeps,
  member: Member,
  body: TurnBody,
  now: number,
): Promise<PreparedTurn> {
  if (!readPolicy(deps.db).enabled) throw new AssistantOffError();
  const price = readAllowedModel(deps.db, body.provider, body.request.model);
  if (!price) throw new ModelNotAllowedError(body.request.model);
  const index = body.request.messages.findIndex((message) => message.provider !== body.provider);
  if (index !== -1)
    throw new BadRequestError([
      {
        path: `json.request.messages.${index}.provider`,
        message: 'Every message must come from the chosen provider.',
      },
    ]);
  const key = readProviderKey(deps.db, body.provider);
  if (!key)
    throw new AssistantOffError(
      `This server has no ${PROVIDERS[body.provider].label} key. Ask an admin to add one.`,
    );
  const limit = weeklyLimit(deps.db, member.id).micros;
  if (limit !== null && weekSpendMicros(deps.db, member.id, now) >= limit)
    throw new OverLimitError(limit, weekResetsAt(now));
  const plaintext = await deps.assistant.keyring.open(body.provider, key);
  return {
    client: safeClient(await deps.assistant.connect(body.provider, plaintext), plaintext),
    price,
  };
}

/** Retains credential redaction at the provider boundary without exposing the key to callers. */
function safeClient(client: ModelClient, key: string): ModelClient {
  return {
    ...client,
    async *streamTurn(request, signal) {
      try {
        yield* client.streamTurn(request, signal);
      } catch (cause) {
        if (!(cause instanceof ProviderError)) throw cause;
        const redacted = key ? cause.message.replaceAll(key, '••••') : cause.message;
        const message =
          redacted.trim() && redacted.length <= 300
            ? redacted
            : `${PROVIDERS[client.provider].label} returned an error. Try again.`;
        const error = new ProviderError(cause.kind, cause.provider, message, cause.status);
        error.cause = cause;
        throw error;
      }
    },
  };
}
