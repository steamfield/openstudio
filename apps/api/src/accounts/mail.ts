/** Delivers one-time links only through the operator's configured SMTP relay. */
import { createTransport } from 'nodemailer';
import { mailbox, type SmtpSettings } from '../cli/mail';
import type { Logger } from '../logging';

/** The address and expiration come from a committed invitation or reset. */
export interface LinkMessage {
  kind: 'invite' | 'reset';
  to: string;
  url: string;
  expiresAt: number;
}

/** A failed send leaves the link valid for manual delivery. */
export type LinkMailer = (message: LinkMessage) => Promise<'sent' | 'failed'>;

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
    const subject = kind === 'invite' ? 'Join OpenStudio' : 'Reset your OpenStudio password';
    try {
      await transport.sendMail({
        from,
        to,
        subject,
        text: `${subject}\n\n${url}\n\nThis link works once and expires ${new Date(expiresAt).toUTCString()}.`,
        signal: AbortSignal.timeout(10000),
      });
      return 'sent';
    } catch (error) {
      logger.warn(
        { kind, aborted: error instanceof Error && error.name === 'AbortError' },
        'Could not confirm account link delivery',
      );
      return 'failed';
    }
  };
}
