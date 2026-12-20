/** Credentials accepted directly by a server behind an authenticated reverse proxy. */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import type { Site } from './public-url';
import type { AppEnv } from './router';
import { matchesToken } from './token';

/** Forwarded visitor headers are authoritative only on a request with the configured secret. */
export function routedByOrigin(c: Context<AppEnv>, site: Site): boolean {
  return Boolean(
    site.originSecret &&
      matchesToken(c.req.header('x-openstudio-origin'), Buffer.from(site.originSecret)),
  );
}

/** Returns absent outside a bearer-authenticated snapshot POST, otherwise valid or invalid. */
export function backupAuthorization(c: Context<AppEnv>, key: string | undefined) {
  if (c.req.path !== '/_studio/v1/backups' || c.req.method !== 'POST') return 'absent';
  const authorization = c.req.header('authorization');
  if (!authorization || !/^Bearer(?:\s|$)/i.test(authorization)) return 'absent';
  const bearer = authorization.match(/^Bearer (\S+)$/i)?.[1];
  if (
    !key ||
    !bearer ||
    !timingSafeEqual(
      createHash('sha256').update(key).digest(),
      createHash('sha256').update(bearer).digest(),
    )
  )
    return 'invalid';
  return 'valid';
}
