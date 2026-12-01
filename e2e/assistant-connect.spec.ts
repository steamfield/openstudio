/** Checks the built app's SDK boundary after connecting through the actual endpoint form. */
import { expect, test } from '@playwright/test';
import { openEditor } from './support/shell';

test('connecting a custom endpoint downloads only the OpenAI adapter SDK', async ({ page }) => {
  const scripts: { url: string; body: Promise<string> }[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') scripts.push({ url: response.url(), body: response.text() });
  });
  await page.route('http://localhost:11434/v1/models', (route) => route.fulfill({ json: { data: [{ id: 'test-model' }] } }));
  await openEditor(page);
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await page.getByRole('textbox', { name: 'Base URL', exact: true }).fill('http://localhost:11434/v1');
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await page.waitForLoadState('networkidle');
  const before = await Promise.all(scripts.map(async ({ url, body }) => ({ url, body: await body })));
  expect(before.filter(({ body }) => body.includes('dangerouslyAllowBrowser')).map(({ url }) => url)).toEqual([]);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await page.waitForLoadState('networkidle');
  const after = await Promise.all(scripts.slice(before.length).map(async ({ url, body }) => ({ url, body: await body })));
  expect(after.filter(({ body }) => body.includes('dangerouslyAllowBrowser')).map(({ url }) => url)).toEqual([expect.stringMatching(/\/assets\/openai-chat-[^/]+\.js$/)]);
  expect(after.filter(({ body }) => body.includes('generativelanguage.googleapis.com') || body.includes('api.anthropic.com')).map(({ url }) => url)).toEqual([]);
});
