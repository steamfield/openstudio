/** A "What changed" click reopens a hidden inspector only when its control is on a Visualize tab. */

import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject } from '@openstudio/core/project';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { afterEach, expect, test, vi } from 'vitest';
import { forgetKey } from '../assistant/keys/vault';
import { connectEndpoint, recordedReply } from '../test/assistant';
import { renderStudio } from '../test/studio';

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

/** Serves one recorded reply for the call from the fake endpoint and leaves other requests alone. */
function provider(call: OperationCall) {
  const responses = recordedReply(call);
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
}

/** Hides the inspector, connects the assistant, and returns the studio with the change row to click. */
async function withHiddenInspector(call: OperationCall, { width = 1440, hide = true } = {}) {
  provider(call);
  const studio = await renderStudio({
    project: newProject(rates),
    viewport: { width, height: 900 },
  });
  const toggle = studio.getByRole('button', { name: 'Inspector', exact: true });
  if (hide) {
    await toggle.click();
    await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  }
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Make the change');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const change = studio
    .getByRole('list', { name: 'What changed', exact: true })
    .getByRole('button');
  await expect.element(change).toBeVisible();
  return { studio, toggle, change };
}

test('a change on a Visualize tab reopens a hidden inspector', async () => {
  const { studio, toggle, change } = await withHiddenInspector({
    name: 'tooltip.set',
    input: { fields: [{ field: 'Rate', title: 'Rate (%)', format: '.1f' }] },
  });
  await change.click();
  await expect.element(studio.getByRole('complementary', { name: 'Inspector' })).toBeVisible();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('a data change opens the Data step and leaves a hidden inspector hidden', async () => {
  const { studio, toggle, change } = await withHiddenInspector({
    name: 'data.setFilter',
    input: { column: 'Region', value: 'North' },
  });
  await change.click();
  await expect.element(studio.getByRole('region', { name: 'Data', exact: true })).toBeVisible();
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect
    .element(studio.getByRole('complementary', { name: 'Inspector', includeHidden: true }))
    .not.toBeVisible();
});

const TOOLTIP_CHANGE: OperationCall = {
  name: 'tooltip.set',
  input: { fields: [{ field: 'Rate', title: 'Rate (%)', format: '.1f' }] },
};

test('below the fit width a Visualize change row closes the assistant to show the displaced inspector', async () => {
  const { studio, toggle, change } = await withHiddenInspector(TOOLTIP_CHANGE, {
    width: 1100,
    hide: false,
  });
  const assistant = studio.getByRole('region', {
    name: 'Assistant',
    exact: true,
    includeHidden: true,
  });
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await change.click();
  await expect.element(studio.getByRole('complementary', { name: 'Inspector' })).toBeVisible();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.element(assistant).not.toBeVisible();
});

test('a Visualize change row pressed on the Data step below the fit width shows the inspector on Visualize', async () => {
  const { studio, toggle, change } = await withHiddenInspector(TOOLTIP_CHANGE, { width: 1100 });
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(studio.getByRole('region', { name: 'Data', exact: true })).toBeVisible();
  await change.click();
  await expect.element(studio.getByRole('complementary', { name: 'Inspector' })).toBeVisible();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(studio.getByRole('region', { name: 'Assistant', exact: true, includeHidden: true }))
    .not.toBeVisible();
});
