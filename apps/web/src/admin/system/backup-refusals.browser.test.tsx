/** Exercises competing backups and backup error envelopes through the accounts transport. */
import { expect, onTestFinished, test } from 'vitest';
import { commands } from 'vitest/browser';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

test('another backup running shows the real 409 sentence and releases the button', async () => {
  const server = await accountsServer();
  await commands.localWrite(server.key, '.openstudio/backup-payload', 'x'.repeat(2_000_000));
  const send = globalThis.fetch;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    if (!String(input).endsWith('/_studio/v1/backups')) return send(input, init);
    // A concurrent admin starts a real snapshot while this tab submits its own request.
    const answers = await Promise.all([send(input, init), send(input, init)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
    const refusal = answers.find((answer) => answer.status === 409);
    if (!refusal) throw new Error('The competing backup did not produce its refusal.');
    return refusal;
  };
  const studio = await renderStudio({ hash: '#/admin/system' });
  const button = studio.getByRole('button', { name: 'Back up now', exact: true });
  await button.click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('A backup is already running. Wait for it to finish.');
  await expect.element(button).toBeEnabled();
});
