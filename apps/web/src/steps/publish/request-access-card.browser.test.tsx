/** The Publish step's account card for a signed-out demo visitor, and its absence elsewhere. */
import { expect, test } from 'vitest';
import { demoPage } from '../../test/demo';
import { renderStudio } from '../../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const CARD_SENTENCE = 'Publishing needs an account. Request access, or run OpenStudio yourself.';

const CARD_LINKS = ['Request access', 'Check request', 'Run OpenStudio'];

/** The account card's links that are on the page, as [name, href] pairs in the card's order. */
function cardLinks(studio: Studio): [string, string | null][] {
  return CARD_LINKS.flatMap((name) =>
    studio
      .getByRole('link', { name, exact: true })
      .elements()
      .map((link): [string, string | null] => [name, link.getAttribute('href')]),
  );
}

test('a remembered request adds Check request, which opens that private page', async () => {
  demoPage();
  localStorage.setItem('openstudio:access-request', '/request/AbCdEfGhIjKlMnOpQrSt_-');
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(studio.getByText(CARD_SENTENCE, { exact: true })).toBeVisible();
  await expect
    .poll(() => cardLinks(studio))
    .toEqual([
      ['Request access', '/request-access'],
      ['Check request', '/request/AbCdEfGhIjKlMnOpQrSt_-'],
      ['Run OpenStudio', '/docs/self-hosting/docker/'],
    ]);
});

test('a remembered link that is not a request page is never offered', async () => {
  demoPage();
  localStorage.setItem(
    'openstudio:access-request',
    '/request/AbCdEfGhIjKlMnOpQrSt_-/../../sign-out',
  );
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(studio.getByText(CARD_SENTENCE, { exact: true })).toBeVisible();
  await expect
    .poll(() => cardLinks(studio))
    .toEqual([
      ['Request access', '/request-access'],
      ['Run OpenStudio', '/docs/self-hosting/docker/'],
    ]);
});

test('the card says the browser charts stay put until the visitor moves them', async () => {
  demoPage();
  const studio = await renderStudio({ hash: '#/publish' });
  await expect
    .element(
      studio.getByText(
        'Your charts stay in this browser. After you sign in, you choose which ones to move to your account.',
        { exact: true },
      ),
    )
    .toBeVisible();
});

test('a browser-only install without the demo shows no account card', async () => {
  localStorage.setItem('openstudio:access-request', '/request/AbCdEfGhIjKlMnOpQrSt_-');
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(studio.getByRole('button', { name: 'Go to Image' })).toBeVisible();
  await expect.element(studio.getByText(CARD_SENTENCE, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('link', { name: 'Request access', exact: true }))
    .not.toBeInTheDocument();
});
