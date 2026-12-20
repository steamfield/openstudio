/** SMTP configuration for accounts-mode invitation and password reset links. */
import { z } from '@hono/zod-openapi';

/** Only the configured relay receives account links. */
export interface SmtpSettings {
  host: string;
  port: number;
  from: string;
  auth?: { user: string; pass: string };
}

/** Reject display names and lists even if a mail client would parse them. */
export function mailbox(address: string): boolean {
  return address.length <= 254 && z.email().safeParse(address).success;
}

/** Validates settings before opening the data folder. An empty Compose environment disables mail. */
export function smtpSettings(
  env: Record<string, string | undefined>,
): SmtpSettings | string | undefined {
  const host = env.OPENSTUDIO_SMTP_HOST;
  const from = env.OPENSTUDIO_SMTP_FROM;
  const port = env.OPENSTUDIO_SMTP_PORT;
  const user = env.OPENSTUDIO_SMTP_USER;
  const pass = env.OPENSTUDIO_SMTP_PASSWORD;
  if (!host && !from && !port && !user && !pass) return undefined;
  if (!host || !z.hostname().safeParse(host).success)
    return 'Set OPENSTUDIO_SMTP_HOST to the mail server hostname.';
  if (!from || !mailbox(from)) return 'Set OPENSTUDIO_SMTP_FROM to one email address.';
  if (port && (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535))
    return 'Set OPENSTUDIO_SMTP_PORT to a port from 1 to 65535.';
  if (Boolean(user) !== Boolean(pass))
    return 'Set both OPENSTUDIO_SMTP_USER and OPENSTUDIO_SMTP_PASSWORD or leave both empty.';
  return {
    host,
    from,
    port: Number(port || 587),
    ...(user && pass ? { auth: { user, pass } } : {}),
  };
}
