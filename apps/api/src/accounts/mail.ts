/** Delivers one-time links only through the operator's configured SMTP relay. */
import { createTransport } from 'nodemailer';
import type { Logger } from '../logging';
import { mailbox, type SmtpSettings } from './mail-settings';

/** The address and expiration come from a committed invitation or reset. */
export interface LinkMessage {
  kind: 'invite' | 'reset';
  to: string;
  url: string;
  expiresAt: number;
}

/** A failed send leaves the link valid for manual delivery. */
export type LinkMailer = (message: LinkMessage) => Promise<'sent' | 'failed'>;

/** Compose the one-time message from the committed URL and its actual deadline. */
export function linkMessage(from: string, { kind, to, url, expiresAt }: LinkMessage) {
  const subject = kind === 'invite' ? 'Join OpenStudio' : 'Reset your OpenStudio password';
  return {
    from,
    to,
    subject,
    text: `${subject}\n\n${url}\n\nThis link works once and expires ${new Date(expiresAt).toUTCString()}.`,
  };
}

/** Connect only on send. Never retry an uncertain SMTP acceptance or log a relay response. */
export function createLinkMailer(
  settings: SmtpSettings | undefined,
  logger: Logger,
): LinkMailer | undefined {
  if (!settings) return undefined;
  const { host, port, from, auth } = settings;
  const transport = createTransport({
    host,
    port,
    auth,
    secure: port === 465,
    requireTLS: port !== 465,
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
  });
  return async ({ kind, to, url, expiresAt }) => {
    if (!mailbox(to)) {
      logger.warn({ kind }, 'Account link requires manual delivery to this address');
      return 'failed';
    }
    try {
      await transport.sendMail({
        ...linkMessage(from, { kind, to, url, expiresAt }),
        signal: AbortSignal.timeout(10000),
      });
      return 'sent';
    } catch (error) {
      logger.warn({ kind, reason: relayFailure(error) }, 'Could not confirm account link delivery');
      return 'failed';
    }
  };
}

/** Only stable categories may leave the transport. Relay text can echo credentials and links. */
function relayFailure(error: unknown): string {
  if (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    [
      'EAUTH',
      'ETLS',
      'EABORT',
      'ECONNECTION',
      'EDNS',
      'ETIMEDOUT',
      'ESOCKET',
      'EENVELOPE',
      'EMESSAGE',
    ].includes(error.code)
  )
    return error.code;
  return 'SMTP';
}
