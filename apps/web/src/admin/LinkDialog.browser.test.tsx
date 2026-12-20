/** Even an uncertain mail outcome must leave the administrator a usable link. */
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { LinkDialog } from './LinkDialog';

test.each([
  ['sent', 'Email sent to sam@example.org.'],
  ['failed', 'Email delivery could not be confirmed. Copy the link and share it directly.'],
] as const)(
  'shows a %s mail outcome with the original one-time link',
  async (delivery, message) => {
    onTestFinished(cleanup);
    const url = 'https://studio.example.org/invite/sample';
    const view = await render(
      <LinkDialog
        delivery={delivery}
        recipient="sam@example.org"
        title="New invitation"
        label="Invite link"
        message="Expires in 7 days."
        url={url}
        onDone={() => {}}
      />,
    );
    const dialog = view.getByRole('dialog', { name: 'New invitation' });
    await expect
      .element(dialog.getByText(`${message} Expires in 7 days.`, { exact: true }))
      .toBeVisible();
    await expect.element(dialog.getByRole('textbox', { name: 'Invite link' })).toHaveValue(url);
    await expect.element(dialog.getByRole('button', { name: 'Copy link' })).toBeEnabled();
  },
);
