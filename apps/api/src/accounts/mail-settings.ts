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
