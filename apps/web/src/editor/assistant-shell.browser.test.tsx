/** Exercises the shell entry and key-gated shortcuts with the real editor and key storage. */

import { deleteDB } from 'idb';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { announceKeyChange, useKeyPresent } from '../assistant/key-present';
import { forgetKey, keepKey } from '../assistant/keys/vault';
import { KEYS_DATABASE } from '../assistant/keys/vault-names';
import { renderStudio } from '../test/studio';
import { Button } from '../ui';

beforeEach(async () => {
  await deleteDB(KEYS_DATABASE);
  announceKeyChange(false);
});
afterEach(async () => {
  await cleanup();
  await deleteDB(KEYS_DATABASE);
  announceKeyChange(false);
});

function ContextualEntry() {
  return useKeyPresent() ? <Button>Ask about this selection</Button> : <p>No connected key</p>;
}

test('Assistant toggles the panel and its Close button restores the inspector', async () => {
  const studio = await renderStudio();
  const toggle = studio.getByRole('button', {
    name: 'Assistant',
    exact: true,
    includeHidden: true,
  });
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true, includeHidden: true });
  const inspector = studio.getByRole('complementary', { name: 'Inspector', includeHidden: true });
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(inspector).toBeVisible();
  await toggle.click();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.element(panel).toBeVisible();
  await expect.element(inspector).not.toBeVisible();
  await toggle.click();
  await expect.element(panel).not.toBeVisible();
  await expect.element(inspector).toBeVisible();
  await toggle.click();
  await panel.getByRole('button', { name: /Close/ }).click();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.element(panel).not.toBeVisible();
  await expect.element(inspector).toBeVisible();
});

test('at 1440 px the open assistant keeps the inspector available', async () => {
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Assistant', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('main', { name: 'Canvas' })).toBeVisible();
  await expect.element(studio.getByRole('complementary', { name: 'Inspector' })).toBeVisible();
});

test('the open panel follows Data and Publish and closing restores the current step', async () => {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true, includeHidden: true });
  await expect.element(panel).toBeVisible();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(studio.getByRole('region', { name: 'Data', exact: true })).toBeVisible();
  await expect.element(panel).toBeVisible();
  await studio.getByRole('link', { name: /^Publish/ }).click();
  const publish = studio.getByRole('complementary', { name: 'Publish', includeHidden: true });
  await expect.element(publish).not.toBeVisible();
  await panel.getByRole('button', { name: /Close/ }).click();
  await expect.element(publish).toBeVisible();
  await expect.element(studio.getByRole('main', { name: 'Canvas' })).toBeVisible();
});

test('contextual entries appear for a session key and disappear after forgetting it', async () => {
  const view = await render(<ContextualEntry />);
  const entry = view.getByRole('button', { name: 'Ask about this selection' });
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
  await expect.element(entry).not.toBeInTheDocument();
  await keepKey('openrouter', 'sk-or-v1-test0000', { remember: false });
  announceKeyChange(true);
  await expect.element(entry).toBeVisible();
  await expect.element(view.getByText('No connected key', { exact: true })).not.toBeInTheDocument();
  await forgetKey('openrouter');
  announceKeyChange(false);
  await expect.element(entry).not.toBeInTheDocument();
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
});

test('remembered records enable contextual entries without an announced session key', async () => {
  await keepKey('openrouter', 'sk-or-v1-test0000', { remember: true });
  const view = await render(<ContextualEntry />);
  const entry = view.getByRole('button', { name: 'Ask about this selection' });
  await expect.element(entry).toBeVisible();
  announceKeyChange(false);
  await expect.element(entry).toBeVisible();
  await forgetKey('openrouter');
  announceKeyChange(false);
  await expect.element(entry).not.toBeInTheDocument();
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
});

test('an encryption key without provider records does not enable contextual entries', async () => {
  await keepKey('openrouter', 'sk-or-v1-test0000', { remember: true });
  const connected = await render(<ContextualEntry />);
  await expect
    .element(connected.getByRole('button', { name: 'Ask about this selection' }))
    .toBeVisible();
  await cleanup();
  await forgetKey('openrouter');
  const view = await render(<ContextualEntry />);
  await expect.element(view.getByText('No connected key', { exact: true })).toBeVisible();
  await expect
    .element(view.getByRole('button', { name: 'Ask about this selection' }))
    .not.toBeInTheDocument();
});
