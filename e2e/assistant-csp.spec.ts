/** Checks the built editor's CSP, script execution and blob-preview inheritance. */
import { expect, type Page, test } from '@playwright/test';
import { drawingOf, embedChart } from './support/embed';
import { goToStep, openEditor, paper, setPreviewWidth } from './support/shell';

const policySelector = 'meta[http-equiv="Content-Security-Policy"]';

/** Injects executable probes and records browser policy violations in a visible output. */
async function injectScripts(page: Page, allowed: string, outside: string) {
  await page.evaluate(
    ({ allowed, outside }) => {
      const violations: string[] = [];
      const output = document.createElement('output');
      output.setAttribute('aria-label', 'Blocked scripts');
      document.body.append(output);
      document.addEventListener('securitypolicyviolation', (event) => {
        violations.push(event.blockedURI === 'inline' ? 'inline' : 'outside');
        output.textContent = violations.sort().join(', ');
      });
      const inline = document.createElement('script');
      inline.textContent =
        "document.body.insertAdjacentHTML('beforeend', '<p>Inline script ran</p>')";
      document.body.append(inline);
      for (const src of [allowed, outside]) {
        const script = document.createElement('script');
        script.src = src;
        document.body.append(script);
      }
    },
    { allowed, outside },
  );
}

/** Reads the preview's stylesheet sources and complete font loading state. */
async function previewAssets(page: Page) {
  return page.evaluate(() => ({
    sheets: [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map(
      ({ href }) => new URL(href).protocol,
    ),
    fonts: [...document.fonts].map(({ family, status }) => ({
      family: family.replaceAll('"', ''),
      status,
    })),
  }));
}

/** Keeps every rendered text and its styling, independent of the popup's width. */
function textStyles(drawing: Awaited<ReturnType<typeof drawingOf>>) {
  return drawing.texts.map(({ text, fill, font }) => ({ text, fill, font }));
}

test('Built HTML declares exactly the script policy for its deployment path', async ({
  page,
  request,
  baseURL,
}, info) => {
  test.skip(info.project.name === 'studio-webkit', 'Policy text is browser-independent');
  // Boundary: Vite's emitted HTML and the browser's effective document policy.
  const response = await request.get('./');
  expect(response.status()).toBe(200);
  const html = await response.text();
  const scriptSource = process.env.STUDIO_TEST_BASE_PATH ? baseURL : "'self'";
  await page.goto('./');
  const policies = await page.evaluate(
    ({ html, selector }) => {
      const source = new DOMParser().parseFromString(html, 'text/html');
      return [...source.querySelectorAll(selector)].map((meta) => ({
        content: meta.getAttribute('content'),
        beforeScript: Boolean(
          meta.compareDocumentPosition(source.querySelector('script')!) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      }));
    },
    { html, selector: policySelector },
  );
  expect(policies).toEqual([
    {
      content: `script-src ${scriptSource}; worker-src ${scriptSource} blob:; object-src 'none'; base-uri 'self'; form-action 'none'`,
      beforeScript: true,
    },
  ]);
  expect(await page.locator(policySelector).getAttribute('content')).toBe(policies[0].content);
  await expect(page.getByRole('heading', { name: 'Make your first chart', exact: true })).toBeVisible();
});

for (const entry of ['./', './openrouter-callback.html', './opendata-callback.html']) {
  test(`The policy blocks inline and outside scripts in ${entry}`, async ({ page, baseURL }) => {
    // Boundary: native CSP enforcement, including a sibling repository on a shared origin.
    const allowed = new URL('csp-allowed.js', baseURL).href;
    const outside = new URL('/sibling/csp-blocked.js', baseURL);
    if (!process.env.STUDIO_TEST_BASE_PATH) outside.hostname = 'localhost';
    for (const [url, label] of [
      [allowed, 'Allowed'],
      [outside.href, 'Outside'],
    ]) {
      await page.route(url, (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: `document.body.insertAdjacentHTML('beforeend', '<p>${label} script ran</p>')`,
        }),
      );
    }
    await page.goto(entry);
    await injectScripts(page, allowed, outside.href);
    await expect(page.getByText('Allowed script ran', { exact: true })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Blocked scripts' })).toHaveText(
      'inline, outside',
    );
    await expect(page.getByText('Inline script ran', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Outside script ran', { exact: true })).toHaveCount(0);
  });
}

test('Test locally draws the complete chart with inherited styles and blob fonts', async ({
  page,
}) => {
  // Boundary: a real blob document inherits the built editor's policy in a second tab.
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await openEditor(page);
  await setPreviewWidth(page, 768);
  await goToStep(page, 'Publish');
  const editorChart = paper(page)
    .locator('svg')
    .filter({ has: page.getByRole('img', { name: /chart showing/ }) });
  await expect(editorChart).toBeVisible();
  const alt = await editorChart
    .getByRole('img', { name: /chart showing/ })
    .getAttribute('aria-label');
  if (!alt) throw new Error('Editor chart has no accessible name.');
  const expected = await drawingOf(editorChart);
  expect(expected.texts.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Test locally', exact: true }).click();
  const preview = await popup;
  await expect(preview).toHaveURL(/^blob:/);
  const chart = embedChart(preview, alt);
  await expect(chart).toBeVisible();
  await preview.evaluate(() => document.fonts.ready.then(() => undefined));
  const actual = await drawingOf(chart);
  expect(actual.marks).toEqual(expected.marks);
  expect(textStyles(actual)).toEqual(textStyles(expected));
  expect(await previewAssets(preview)).toEqual({
    sheets: ['blob:', 'blob:'],
    fonts: [
      { family: 'Inter', status: 'loaded' },
      { family: 'Schibsted Grotesk Variable', status: 'loaded' },
    ],
  });
  await preview.close();
});
