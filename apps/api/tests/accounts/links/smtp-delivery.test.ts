/** A relay refusing STARTTLS must never see a recipient, credentials or the one-time URL. */
import { expect, test } from 'bun:test';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createLinkMailer, linkMessage } from '../../../src/accounts/mail';
import { createLogger } from '../../../src/logging';

test('refuses recipient lists and injected headers before SMTP and redacts the relay refusal', async () => {
  const commands: string[] = [];
  const relay = createServer((socket) => {
    socket.write('220 relay.example.org\r\n');
    socket.on('data', (chunk) => {
      const verb = chunk.toString().split(' ')[0];
      commands.push(verb);
      if (verb === 'EHLO') socket.write('250-relay.example.org\r\n250 STARTTLS\r\n');
      else socket.end('454 private relay response\r\n');
    });
  });
  relay.listen(0, '127.0.0.1');
  await once(relay, 'listening');
  try {
    const address = relay.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP relay');
    const records: unknown[] = [];
    const logger = createLogger('warn', {
      write(line: string) {
        records.push(JSON.parse(line));
      },
    });
    const send = createLinkMailer(
      {
        host: '127.0.0.1',
        port: address.port,
        from: 'desk@example.org',
        auth: { user: 'admin', pass: 'secret' },
      },
      logger,
    );
    if (!send) throw new Error('Expected SMTP to be enabled');
    const deliver = (to: string) =>
      send({
        kind: 'invite',
        to,
        url: 'https://studio.example.org/invite/example',
        expiresAt: Date.now() + 60000,
      });
    expect(await deliver('a@b.org,c@d.org')).toBe('failed');
    expect(await deliver('a@b.org\r\nBcc: c@d.org')).toBe('failed');
    expect(commands).toEqual([]);
    expect(await deliver('a@b.org')).toBe('failed');
    expect(commands).toEqual(['EHLO', 'STARTTLS\r\n']);
    const warning = { level: 'warn', time: expect.any(String), kind: 'invite' };
    const manual = { ...warning, msg: 'Account link requires manual delivery to this address' };
    expect(records).toEqual([
      manual,
      manual,
      { ...warning, reason: 'ETLS', msg: 'Could not confirm account link delivery' },
    ]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      relay.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test.each(['invite', 'reset'] as const)(
  'the %s email names the destination, single-use link and its UTC deadline',
  (kind) => {
    const from = 'desk@example.org';
    const to = 'bea@example.org';
    const url = `https://studio.example.org/${kind}/one-time-code`;
    const subject = kind === 'invite' ? 'Join OpenStudio' : 'Reset your OpenStudio password';
    expect(linkMessage(from, { kind, to, url, expiresAt: Date.UTC(2026, 11, 20, 16, 30) })).toEqual(
      {
        from,
        to,
        subject,
        text: `${subject}\n\n${url}\n\nThis link works once and expires Sun, 20 Dec 2026 16:30:00 GMT.`,
      },
    );
  },
);
